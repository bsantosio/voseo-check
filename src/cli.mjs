#!/usr/bin/env node
/**
 * CLI. Sin argumentos el modo se deduce del entorno (ver `detectMode`);
 * los flags lo fuerzan.
 */

import { existsSync } from 'node:fs'
import process from 'node:process'

import { loadConfig } from './config.mjs'
import { detectInLines } from './detect.mjs'
import { compileIgnore } from './ignore.mjs'
import { runInit } from './init.mjs'
import { report, reportJson } from './report.mjs'
import { collectLines, detectMode, projectRoot, unmergedFiles } from './sources.mjs'

const HELP = `
voseo-check — detecta voseo rioplatense en las líneas que agregas.

  npx voseo-check                  revisa lo que corresponda según el contexto
  npx voseo-check docs/            acota la revisión a una ruta
  npx voseo-check --all            audita el proyecto completo
  npx voseo-check init             instala hooks y CI (pregunta qué instalar)

Modos (normalmente no hace falta elegirlos):
  --staged                         solo lo que está en el índice
  --base <ref>                     diff contra una referencia git
  --all                            todos los archivos, no solo el diff

Opciones:
  --strict                         sale con código 1 si hay hallazgos
  --format <text|json>             formato de salida (default: text)
  --github                         emite anotaciones de GitHub Actions
  --quiet                          no imprime nada si no hay hallazgos
  -h, --help                       esta ayuda

init acepta banderas para uso no interactivo:
  --pre-commit / --no-pre-commit   hook de commit (por defecto sí)
  --pre-push   / --no-pre-push     hook de push (por defecto no)
  --ci         / --no-ci           workflow de pull request (por defecto sí)
  --scope <diff|all>               qué abarca la revisión (por defecto diff)
  --strict                         fallar en vez de avisar
  --yes                            no preguntar aunque haya terminal

Configuración (opcional), en package.json → "voseo" o en voseo.config.json:
  { "ignore": ["docs/legacy/**"], "terms": {}, "allow": [], "strict": false }

Escape puntual: escribe voseo-ok al final de la línea.
`

/**
 * @param {string[]} args
 */
function parseArgs(args) {
  if (args.includes('-h') || args.includes('--help')) {
    console.log(HELP.trim())
    process.exit(0)
  }

  const flags = new Set(['--all', '--staged', '--strict', '--github', '--quiet'])
  const valued = new Set(['--base', '--format'])

  const paths = []
  let base = ''
  let format = 'text'

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]

    if (valued.has(arg)) {
      const value = args[i + 1]
      if (!value || value.startsWith('-')) {
        console.error(`voseo-check: ${arg} necesita un valor`)
        process.exit(2)
      }
      if (arg === '--base') base = value
      else format = value
      i += 1
      continue
    }

    if (flags.has(arg)) continue

    if (arg.startsWith('-')) {
      console.error(`voseo-check: opción desconocida ${arg}`)
      process.exit(2)
    }

    paths.push(arg)
  }

  if (!['text', 'json'].includes(format)) {
    console.error(`voseo-check: --format acepta "text" o "json", no "${format}"`)
    process.exit(2)
  }

  const explicit = args.includes('--all')
    ? { mode: 'all', reason: '--all' }
    : base
      ? { mode: 'base', base, reason: `--base ${base}` }
      : args.includes('--staged')
        ? { mode: 'staged', reason: '--staged' }
        : null

  return {
    explicit,
    paths,
    format,
    strict: args.includes('--strict'),
    github: args.includes('--github'),
    quiet: args.includes('--quiet'),
  }
}

function main() {
  const argv = process.argv.slice(2)

  if (argv[0] === 'init') {
    runInit(argv.slice(1)).then((code) => process.exit(code))
    return
  }

  const flags = parseArgs(argv)

  let config
  try {
    config = loadConfig(projectRoot())
  } catch (error) {
    console.error(`voseo-check: ${error.message}`)
    process.exit(2)
  }

  // Una ruta mal escrita no debe pasar por "sin hallazgos".
  for (const path of flags.paths) {
    if (!existsSync(path)) {
      console.error(`voseo-check: la ruta «${path}» no existe`)
      process.exit(2)
    }
  }

  const selection = { ...(flags.explicit ?? detectMode()), paths: flags.paths }
  const strict = flags.strict || config.strict === true
  const isIgnored = compileIgnore(config.ignore)

  let lines
  try {
    lines = collectLines(selection, isIgnored)
  } catch (error) {
    const detail =
      error.name === 'BaseNotReachableError'
        ? error.message
        : `no se pudieron leer los archivos (${error.message})`
    console.error(`voseo-check: ${detail}`)
    process.exit(2)
  }

  const findings = detectInLines(lines, { extraTerms: config.extraTerms }).filter(
    (finding) => !config.allow.has(finding.term.toLowerCase()),
  )

  // En los modos de diff, un merge sin resolver deja archivos fuera del diff.
  const unmerged = selection.mode === 'all' ? [] : unmergedFiles()

  if (flags.format === 'json') {
    process.exit(reportJson(findings, { strict, selection, unmerged }))
  }

  if (!flags.quiet && !flags.explicit) {
    console.log(`voseo-check: ${selection.reason}`)
  }

  process.exit(report(findings, { ...flags, strict, mode: selection.mode, unmerged }))
}

main()
