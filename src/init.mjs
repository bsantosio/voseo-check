/**
 * `voseo-check init`: escribe el workflow de CI y el hook de pre-commit.
 * Idempotente — informa y salta lo que ya existe.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import { projectRoot } from './sources.mjs'

const WORKFLOW_PATH = '.github/workflows/voseo.yml'
const HOOK_PATH = '.husky/pre-commit'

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

/**
 * @param {string} root
 * @param {string} path
 * @param {string} content
 * @param {string[]} done
 * @param {string[]} skipped
 */
function writeIfMissing(root, path, content, done, skipped) {
  const full = resolve(root, path)

  if (existsSync(full)) {
    skipped.push(path)
    return
  }

  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content, 'utf8')
  done.push(path)
}

/**
 * Husky redirige los hooks con core.hooksPath y deja su runtime en .husky/_.
 * Sin eso, un archivo en .husky/pre-commit no lo ejecuta nadie.
 * @param {string} root
 * @returns {boolean}
 */
function isHuskyInstalled(root) {
  return existsSync(resolve(root, '.husky/_'))
}

/**
 * @returns {number} exit code
 */
export function runInit() {
  const root = projectRoot()

  if (!existsSync(resolve(root, '.git'))) {
    console.error('voseo-check init: esto no parece un repositorio git.')
    return 2
  }

  /** @type {string[]} */
  const done = []
  /** @type {string[]} */
  const skipped = []

  writeIfMissing(root, WORKFLOW_PATH, WORKFLOW, done, skipped)

  // El hook se agrega al pre-commit existente, no lo reemplaza.
  const hookFull = resolve(root, HOOK_PATH)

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

  if (!isHuskyInstalled(root)) {
    console.log(
      '\nAviso: husky no está instalado, así que git ignora .husky/pre-commit.' +
        '\n  Para activarlo:  npx husky init' +
        '\n  El job de CI funciona igual.',
    )
  }

  console.log('\nListo. El check avisa, no bloquea.')
  console.log('\nConfiguración opcional, en package.json:')
  console.log('  "voseo": { "ignore": ["docs/legacy/**"], "strict": true }')

  return 0
}
