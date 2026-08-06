#!/usr/bin/env node
/**
 * CLI de voseo-check.
 *
 * El caso de uso principal es SIN argumentos: `npx voseo-check` mira el
 * entorno y elige el modo correcto. Los flags están para forzar algo distinto,
 * no para el uso diario.
 */

import process from 'node:process'

import { loadConfig } from './config.mjs'
import { detectInLines } from './detect.mjs'
import { loadIgnore } from './ignore.mjs'
import { report } from './report.mjs'
import { runInit } from './init.mjs'
import { collectLines, detectMode } from './sources.mjs'

const HELP = `
voseo-check — detecta voseo rioplatense en las líneas que agregas.

  npx voseo-check              revisa lo que corresponda según el contexto
  npx voseo-check init         instala el hook y el workflow en este repo

Modos (normalmente no hace falta elegirlos):
  --staged                     solo lo que está en el índice
  --base <ref>                 diff contra una referencia git
  --all                        auditoría del repositorio completo

Opciones:
  --strict                     sale con código 1 si hay hallazgos
  --github                     emite anotaciones de GitHub Actions
  --quiet                      no imprime nada si no hay hallazgos
  -h, --help                   esta ayuda

Configuración opcional del repo:
  .voseoignore                 rutas a excluir (sintaxis tipo .gitignore)
  voseo.config.json            { terms, allow, strict }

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

  const baseIndex = args.indexOf('--base')
  const base = baseIndex !== -1 ? args[baseIndex + 1] : ''

  if (baseIndex !== -1 && (!base || base.startsWith('--'))) {
    console.error('voseo-check: --base necesita una referencia git (ej. --base origin/develop)')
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
    strict: args.includes('--strict'),
    github: args.includes('--github'),
    quiet: args.includes('--quiet'),
  }
}

function main() {
  const argv = process.argv.slice(2)

  if (argv[0] === 'init') {
    process.exit(runInit())
  }

  const flags = parseArgs(argv)

  let config
  try {
    config = loadConfig()
  } catch (error) {
    console.error(`voseo-check: ${error.message}`)
    process.exit(2)
  }

  const selection = flags.explicit ?? detectMode()
  const strict = flags.strict || config.strict === true

  let lines
  try {
    lines = collectLines(selection, loadIgnore())
  } catch (error) {
    console.error(`voseo-check: no se pudo leer el diff (${error.message})`)
    process.exit(2)
  }

  const findings = detectInLines(lines, { extraTerms: config.extraTerms }).filter(
    (finding) => !config.allow.has(finding.term.toLowerCase()),
  )

  if (!flags.quiet && !flags.explicit) {
    console.log(`voseo-check: ${selection.reason}`)
  }

  process.exit(report(findings, { ...flags, strict, mode: selection.mode }))
}

main()
