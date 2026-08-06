/**
 * De dónde salen las líneas a revisar.
 *
 * El objetivo es que `npx voseo-check` sin argumentos haga lo correcto en los
 * tres contextos donde se usa: CI sobre un PR, hook de pre-commit, y una
 * corrida manual en una rama. Pedir flags para eso es fricción que termina en
 * que nadie lo corre.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

/**
 * Rutas que nunca contienen prosa propia. Van acá y no en `.voseoignore`
 * porque no son una decisión del equipo: un lockfile o un PNG jamás deberían
 * revisarse. `.voseoignore` es para decisiones de contenido.
 */
const EXCLUDED_PATTERNS = [
  /(^|\/)node_modules\//,
  /(^|\/)dist\//,
  /(^|\/)build\//,
  /(^|\/)coverage\//,
  /(^|\/)\.next\//,
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/,
  /\.lock$/,
  /\.min\.(js|css)$/,
  /\.(png|jpe?g|gif|webp|avif|ico|svg|pdf|woff2?|ttf|eot|mp4|zip|gz)$/i,
]

/**
 * @param {string} path
 * @param {(path: string) => boolean} isIgnoredByConfig
 * @returns {boolean}
 */
export function isExcluded(path, isIgnoredByConfig = () => false) {
  return EXCLUDED_PATTERNS.some((pattern) => pattern.test(path)) || isIgnoredByConfig(path)
}

/**
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

/**
 * @param {string[]} args
 * @returns {string | null}
 */
function tryGit(args) {
  try {
    return git(args)
  } catch {
    return null
  }
}

/**
 * Elige el modo mirando el entorno, en orden de especificidad.
 *
 * 1. CI de GitHub sobre un PR: la base del PR es la respuesta correcta y la
 *    sabe el runner, no el usuario.
 * 2. Hay algo en el índice: es un pre-commit, revisar eso.
 * 3. Hay una rama base razonable: comparar contra ella.
 * 4. Nada de lo anterior: el árbol completo, avisando que es una auditoría.
 *
 * @returns {{ mode: 'base' | 'staged' | 'all', base?: string, reason: string }}
 */
export function detectMode() {
  const prBase = process.env.GITHUB_BASE_REF

  if (prBase) {
    return { mode: 'base', base: `origin/${prBase}`, reason: `PR contra ${prBase}` }
  }

  const staged = tryGit(['diff', '--cached', '--name-only'])
  if (staged && staged.trim()) {
    return { mode: 'staged', reason: 'hay cambios en el índice' }
  }

  const base = findDefaultBase()
  if (base) {
    return { mode: 'base', base, reason: `rama base ${base}` }
  }

  return { mode: 'all', reason: 'sin rama base detectable' }
}

/**
 * La rama de integración del repo, sin asumir que se llama main.
 * @returns {string | null}
 */
function findDefaultBase() {
  const head = tryGit(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
  const fromHead = head?.trim().replace(/^refs\/remotes\//, '')

  for (const candidate of [fromHead, 'origin/develop', 'origin/main', 'origin/master']) {
    if (!candidate) continue
    if (tryGit(['rev-parse', '--verify', '--quiet', candidate])) {
      // Contra la propia rama no tiene sentido comparar.
      const current = tryGit(['rev-parse', '--abbrev-ref', 'HEAD'])?.trim()
      if (current && candidate.endsWith(`/${current}`)) continue
      return candidate
    }
  }

  return null
}

/**
 * `--unified=0` deja solo las líneas realmente añadidas, sin contexto: sin eso
 * una línea vecina intacta se reportaría como hallazgo nuevo en cada commit.
 * @param {{ mode: string, base?: string }} options
 * @returns {string}
 */
function readDiff({ mode, base }) {
  const args =
    mode === 'staged'
      ? ['diff', '--cached', '--unified=0', '--no-color', '--diff-filter=ACMR']
      : ['diff', `${base}...HEAD`, '--unified=0', '--no-color', '--diff-filter=ACMR']

  return git(args)
}

/**
 * @param {string} diff
 * @param {(path: string) => boolean} isIgnoredByConfig
 * @returns {{ file: string, line: number, text: string }[]}
 */
export function collectAddedLines(diff, isIgnoredByConfig) {
  const added = []
  let file = ''
  let lineNumber = 0

  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) {
      const path = raw.slice(4)
      file = path === '/dev/null' ? '' : path.replace(/^b\//, '')
      continue
    }

    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
    if (hunk) {
      lineNumber = Number(hunk[1])
      continue
    }

    // "+++" ya se consumió arriba, así que acá un "+" es siempre contenido.
    if (raw.startsWith('+')) {
      if (file && !isExcluded(file, isIgnoredByConfig)) {
        added.push({ file, line: lineNumber, text: raw.slice(1) })
      }
      lineNumber += 1
    }
  }

  return added
}

/**
 * Todas las líneas versionadas. Es una auditoría puntual del estado actual, no
 * el modo de trabajo: los hooks y el CI miran el diff para no volver a
 * reportar lo que ya estaba.
 * @param {(path: string) => boolean} isIgnoredByConfig
 * @returns {{ file: string, line: number, text: string }[]}
 */
export function collectAllLines(isIgnoredByConfig) {
  const tracked = git(['ls-files', '-z'])
  const lines = []

  for (const file of tracked.split('\0')) {
    if (!file || isExcluded(file, isIgnoredByConfig)) continue

    let content
    try {
      content = readFileSync(file, 'utf8')
    } catch {
      continue // binario, symlink roto o archivo ausente en el working tree
    }

    // Heurística barata para saltar binarios que igual llegaron hasta acá.
    if (content.includes('\u0000')) continue

    content.split('\n').forEach((text, index) => {
      lines.push({ file, line: index + 1, text })
    })
  }

  return lines
}

/**
 * @param {{ mode: string, base?: string }} options
 * @param {(path: string) => boolean} isIgnoredByConfig
 * @returns {{ file: string, line: number, text: string }[]}
 */
export function collectLines(options, isIgnoredByConfig) {
  return options.mode === 'all'
    ? collectAllLines(isIgnoredByConfig)
    : collectAddedLines(readDiff(options), isIgnoredByConfig)
}
