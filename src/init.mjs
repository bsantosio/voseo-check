/**
 * `voseo-check init` — deja el repo integrado en una sola corrida.
 *
 * Es idempotente y no pisa nada: si un archivo ya existe lo informa y sigue.
 * La idea es que integrar esto en un repo nuevo cueste un comando, no una
 * página de documentación que nadie lee entera.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const WORKFLOW_PATH = '.github/workflows/voseo.yml'
const HOOK_PATH = '.husky/pre-commit'
const IGNORE_PATH = '.voseoignore'

const WORKFLOW = `name: Voseo

on:
  pull_request:

jobs:
  voseo:
    name: Voseo argentino
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: bsantosio/voseo-check@v1
`

const HOOK_LINE = 'npx --yes voseo-check --staged --quiet || true'

const IGNORE = `# Rutas que voseo-check no debe revisar (sintaxis tipo .gitignore).
#
# Los binarios, lockfiles y directorios de build ya se excluyen solos: esto es
# para decisiones de contenido, como documentación que cita voseo a propósito.

# CHANGELOG.md
# docs/legacy/**
`

/**
 * @param {string} path
 * @param {string} content
 * @param {string[]} done
 * @param {string[]} skipped
 */
function writeIfMissing(path, content, done, skipped) {
  const full = resolve(process.cwd(), path)

  if (existsSync(full)) {
    skipped.push(path)
    return
  }

  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content, 'utf8')
  done.push(path)
}

/**
 * @returns {number} exit code
 */
export function runInit() {
  if (!existsSync(resolve(process.cwd(), '.git'))) {
    console.error('voseo-check init: esto no parece un repositorio git.')
    return 2
  }

  const done = []
  const skipped = []

  writeIfMissing(WORKFLOW_PATH, WORKFLOW, done, skipped)
  writeIfMissing(IGNORE_PATH, IGNORE, done, skipped)

  // El hook se agrega al pre-commit existente en vez de reemplazarlo: casi
  // todos los repos ya tienen algo ahí.
  const hookFull = resolve(process.cwd(), HOOK_PATH)

  if (existsSync(hookFull)) {
    const current = readFileSync(hookFull, 'utf8')

    if (current.includes('voseo-check')) {
      skipped.push(`${HOOK_PATH} (ya lo invoca)`)
    } else {
      writeFileSync(hookFull, `${current.trimEnd()}\n\n${HOOK_LINE}\n`, 'utf8')
      done.push(`${HOOK_PATH} (línea agregada)`)
    }
  } else {
    mkdirSync(dirname(hookFull), { recursive: true })
    writeFileSync(hookFull, `${HOOK_LINE}\n`, 'utf8')
    chmodSync(hookFull, 0o755)
    done.push(HOOK_PATH)
  }

  for (const path of done) console.log(`  creado   ${path}`)
  for (const path of skipped) console.log(`  ya existe ${path}`)

  console.log('\nListo. El check avisa, no bloquea.')
  console.log('Para que falle el build: --strict, o "strict": true en voseo.config.json')

  return 0
}
