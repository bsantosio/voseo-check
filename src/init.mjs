/**
 * `voseo-check init`: instala hooks y workflow según lo que se elija.
 *
 * Con TTY pregunta; sin TTY (CI, scripts) aplica banderas y defaults sin
 * bloquearse. Idempotente: informa y salta lo que ya existe.
 */

import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'

import { projectRoot } from './sources.mjs'

const WORKFLOW_PATH = '.github/workflows/voseo.yml'
const PRE_COMMIT_PATH = '.husky/pre-commit'
const PRE_PUSH_PATH = '.husky/pre-push'

/**
 * @param {{ strict: boolean }} options
 * @returns {string}
 */
function workflow({ strict }) {
  const withInput = strict ? '\n        with:\n          strict: "true"' : ''

  return `name: Voseo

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
      - uses: bsantosio/voseo-check@v1${withInput}
`
}

/**
 * Cómo ejecuta cada gestor un binario que no está instalado.
 * @type {Record<string, string>}
 */
const RUNNERS = {
  pnpm: 'pnpm dlx',
  yarn: 'yarn dlx',
  bun: 'bunx',
  npm: 'npx --yes',
}

/**
 * Gestor de paquetes del repo. `packageManager` en package.json es la
 * declaración explícita y gana; si no está, lo dice el lockfile.
 * @param {string} root
 * @returns {string}
 */
function detectRunner(root) {
  const packagePath = resolve(root, 'package.json')

  if (existsSync(packagePath)) {
    try {
      const declared = JSON.parse(readFileSync(packagePath, 'utf8')).packageManager
      const name = typeof declared === 'string' ? declared.split('@')[0] : ''
      if (name in RUNNERS) return RUNNERS[name]
    } catch {
      /* package.json ilegible: decide el lockfile */
    }
  }

  const lockfiles = [
    ['pnpm-lock.yaml', 'pnpm'],
    ['yarn.lock', 'yarn'],
    ['bun.lock', 'bun'],
    ['bun.lockb', 'bun'],
  ]

  for (const [lockfile, name] of lockfiles) {
    if (existsSync(resolve(root, lockfile))) return RUNNERS[name]
  }

  return RUNNERS.npm
}

/**
 * El hook avisa y nunca frena el commit: `--strict` vive en la configuración,
 * para que la decisión de bloquear se tome en un solo lugar.
 * @param {{ scope: string, staged: boolean, runner: string }} options
 * @returns {string}
 */
function hook({ scope, staged, runner }) {
  const args = [scope === 'all' ? '--all' : staged ? '--staged' : '', '--quiet']
    .filter(Boolean)
    .join(' ')

  return `${runner} voseo-check ${args} || true\n`
}

/**
 * @param {string} root
 * @param {string} path
 * @param {string} content
 * @param {string[]} done
 * @param {string[]} skipped
 * @param {string[]} failed
 */
function writeIfMissing(root, path, content, done, skipped, failed) {
  const full = resolve(root, path)

  if (existsSync(full)) {
    skipped.push(path)
    return
  }

  try {
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content, 'utf8')
    done.push(path)
  } catch (error) {
    failed.push(`${path}: ${error.message}`)
  }
}

/**
 * Agrega la línea a un hook existente en vez de reemplazarlo.
 * @param {string} root
 * @param {string} path
 * @param {string} line
 * @param {string[]} done
 * @param {string[]} skipped
 * @param {string[]} failed
 */
function addHook(root, path, line, done, skipped, failed) {
  const full = resolve(root, path)

  // Escribir a través de un enlace modificaría un hook compartido fuera del
  // proyecto. `existsSync` sigue el enlace, así que uno roto lo esquivaría.
  try {
    if (lstatSync(full).isSymbolicLink()) {
      failed.push(`${path}: es un enlace simbólico`)
      return
    }
  } catch {
    /* no existe: se crea más abajo */
  }

  try {
    if (!existsSync(full)) {
      mkdirSync(dirname(full), { recursive: true })
      writeFileSync(full, line, 'utf8')
      chmodSync(full, 0o755)
      done.push(path)
      return
    }

    const current = readFileSync(full, 'utf8')

    if (current.includes('voseo-check')) {
      skipped.push(`${path} (ya lo invoca)`)
      return
    }

    // Una línea después de `exec <programa>` nunca se ejecuta. `exec` con solo
    // redirecciones (`exec < /dev/tty`, el patrón de husky) no reemplaza nada.
    if (/^\s*exec\s+[^<>\s]/m.test(current)) {
      failed.push(`${path}: contiene un \`exec\`; agrega la línea a mano antes de él:\n    ${line.trim()}`)
      return
    }

    writeFileSync(full, `${current.trimEnd()}\n\n${line}`, 'utf8')
    done.push(`${path} (línea agregada)`)
  } catch (error) {
    failed.push(`${path}: ${error.message}`)
  }
}

/**
 * Husky redirige los hooks con core.hooksPath y deja su runtime en .husky/_.
 * Sin eso, un archivo en .husky/ no lo ejecuta nadie.
 * @param {string} root
 * @returns {boolean}
 */
function isHuskyInstalled(root) {
  return existsSync(resolve(root, '.husky/_'))
}

/**
 * `strict` NO se escribe en package.json: reescribir el archivo del proyecto
 * con JSON.stringify le cambia la indentación, y con enteros grandes o
 * notación exponencial pierde datos. Se indica qué agregar y lo agrega quien
 * corresponde.
 *
 * @param {string} root
 * @param {string[]} notes
 */
function explainStrict(root, notes) {
  // En package.json la configuración vive bajo la clave `voseo`; en el archivo
  // propio, el objeto ES la configuración.
  const [target, snippet] = existsSync(resolve(root, 'package.json'))
    ? ['package.json', '"voseo": { "strict": true }']
    : ['voseo.config.json', '{ "strict": true }']

  notes.push(`Para que falle el build, agrega esto a ${target}:\n    ${snippet}`)
}

/**
 * @param {string[]} args
 * @returns {{ interactive: boolean, preCommit: boolean | null, prePush: boolean | null, ci: boolean | null, scope: string | null, strict: boolean | null }}
 */
function parseInitArgs(args) {
  const has = (/** @type {string} */ flag) => args.includes(flag)
  const scopeIndex = args.indexOf('--scope')

  return {
    interactive: has('--interactive') || (process.stdin.isTTY === true && !has('--yes')),
    preCommit: has('--no-pre-commit') ? false : has('--pre-commit') ? true : null,
    prePush: has('--no-pre-push') ? false : has('--pre-push') ? true : null,
    ci: has('--no-ci') ? false : has('--ci') ? true : null,
    scope: scopeIndex === -1 ? null : args[scopeIndex + 1],
    strict: has('--no-strict') ? false : has('--strict') ? true : null,
  }
}

/**
 * Espera activa breve, para reintentar una lectura de stdin que aún no tiene
 * datos. `Atomics.wait` bloquea sin quemar CPU y no necesita dependencias.
 * @param {number} ms
 */
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/**
 * Fuente de respuestas. Con terminal se pregunta de a una; sin terminal se
 * consume el stdin ya escrito, que es lo que permite probar el flujo completo.
 * @returns {((prompt: string) => Promise<string>) & { close: () => void }}
 */
function createPrompt() {
  if (process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const asker = Object.assign(
      (/** @type {string} */ prompt) => rl.question(prompt),
      { close: () => rl.close() },
    )
    return asker
  }

  /** @type {string[]} */
  // Un pipe sin datos todavía devuelve EAGAIN; tragarlo haría que todas las
  // respuestas cayeran al default sin que nadie se entere.
  let piped = []
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      piped = readFileSync(0, 'utf8').split('\n')
      break
    } catch (error) {
      if (error.code !== 'EAGAIN') break
      sleepSync(20)
    }
  }

  let index = 0

  return Object.assign(
    async (/** @type {string} */ prompt) => {
      process.stdout.write(prompt)
      const answer = piped[index] ?? ''
      index += 1
      process.stdout.write(`${answer}\n`)
      return answer
    },
    { close: () => {} },
  )
}

/**
 * @param {(prompt: string) => Promise<string>} prompt
 * @param {string} question
 * @param {boolean} fallback
 * @returns {Promise<boolean>}
 */
async function ask(prompt, question, fallback) {
  const suffix = fallback ? '[S/n]' : '[s/N]'
  const answer = (await prompt(`${question} ${suffix} `)).trim().toLowerCase()

  if (answer === '') return fallback
  return ['s', 'si', 'sí', 'y', 'yes'].includes(answer)
}

/**
 * @typedef {{ preCommit: boolean, prePush: boolean, ci: boolean, scope: string, strict: boolean }} InitAnswers
 */

/**
 * @param {InitAnswers} defaults
 * @returns {Promise<InitAnswers>}
 */
async function askAll(defaults) {
  const prompt = createPrompt()

  try {
    console.log('voseo-check init\n')

    const preCommit = await ask(prompt, 'Revisar antes de cada commit (pre-commit)?', defaults.preCommit)
    const prePush = await ask(prompt, 'Revisar antes de cada push (pre-push)?', defaults.prePush)
    const ci = await ask(prompt, 'Agregar el workflow de CI para los pull requests?', defaults.ci)

    const scopeAnswer = (
      await prompt('\nQué abarca la revisión?\n  1) solo lo que cambia (recomendado)\n  2) todo el proyecto\n> ')
    ).trim()
    const scope = scopeAnswer === '2' ? 'all' : 'diff'

    const strict = await ask(prompt, '\nDebe fallar el build cuando encuentra voseo?', defaults.strict)

    console.log('')
    return { preCommit, prePush, ci, scope, strict }
  } finally {
    prompt.close()
  }
}

/**
 * @param {string[]} [args]
 * @returns {Promise<number>} exit code
 */
export async function runInit(args = []) {
  const root = projectRoot()

  if (!existsSync(resolve(root, '.git'))) {
    console.error('voseo-check init: esto no parece un repositorio git.')
    return 2
  }

  const flags = parseInitArgs(args)
  const defaults = {
    preCommit: flags.preCommit ?? true,
    prePush: flags.prePush ?? false,
    ci: flags.ci ?? true,
    scope: flags.scope ?? 'diff',
    strict: flags.strict ?? false,
  }

  if (!['diff', 'all'].includes(defaults.scope)) {
    console.error(`voseo-check init: --scope acepta "diff" o "all", no "${defaults.scope}"`)
    return 2
  }

  const answers = flags.interactive ? await askAll(defaults) : defaults

  /** @type {string[]} */
  const done = []
  /** @type {string[]} */
  const skipped = []
  /** @type {string[]} */
  const failed = []

  if (answers.ci) {
    writeIfMissing(root, WORKFLOW_PATH, workflow({ strict: answers.strict }), done, skipped, failed)
  }

  const runner = detectRunner(root)

  if (answers.preCommit) {
    const line = hook({ scope: answers.scope, staged: true, runner })
    addHook(root, PRE_COMMIT_PATH, line, done, skipped, failed)
  }

  if (answers.prePush) {
    const line = hook({ scope: answers.scope, staged: false, runner })
    addHook(root, PRE_PUSH_PATH, line, done, skipped, failed)
  }

  /** @type {string[]} */
  const notes = []
  if (answers.strict) explainStrict(root, notes)

  for (const path of done) console.log(`  creado   ${path}`)
  for (const path of skipped) console.log(`  ya existe ${path}`)

  for (const note of notes) console.log(`\n${note}`)

  if ((answers.preCommit || answers.prePush) && !isHuskyInstalled(root)) {
    console.log(
      '\nAviso: husky no está instalado, así que git ignora los hooks de .husky/.' +
        '\n  Para activarlo:  npx husky init',
    )
  }

  if (failed.length > 0) {
    for (const problem of failed) console.error(`  falló   ${problem}`)
    console.error('\nvoseo-check init: quedó incompleto.')
    return 2
  }

  console.log(
    answers.strict
      ? '\nListo. El check falla cuando encuentra voseo.'
      : '\nListo. El check avisa, no bloquea.',
  )

  return 0
}
