/**
 * Obtención de las líneas a revisar: selección de modo y lectura de archivos.
 */

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** Rutas sin prosa propia, excluidas siempre. */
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
 * Sondeo: devuelve null en lugar de lanzar, y silencia stderr.
 * @param {string[]} args
 * @returns {string | null}
 */
function tryGit(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return null
  }
}

/**
 * Elige el modo según el entorno, en este orden:
 *
 *   1. PR en GitHub Actions  → diff contra la base del PR
 *   2. Índice con contenido  → staged
 *   3. Rama base detectable  → diff contra ella
 *   4. Ninguno               → todos los archivos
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
 * Primera rama base que exista entre origin/HEAD, develop, main y master.
 * @returns {string | null}
 */
function findDefaultBase() {
  const head = tryGit(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
  const fromHead = head?.trim().replace(/^refs\/remotes\//, '')

  for (const candidate of [fromHead, 'origin/develop', 'origin/main', 'origin/master']) {
    if (!candidate) continue
    if (tryGit(['rev-parse', '--verify', '--quiet', candidate])) {
      // Comparar una rama contra sí misma no da diff.
      const current = tryGit(['rev-parse', '--abbrev-ref', 'HEAD'])?.trim()
      if (current && candidate.endsWith(`/${current}`)) continue
      return candidate
    }
  }

  return null
}

/**
 * Diff del modo pedido. `--unified=0` evita que las líneas de contexto se
 * cuenten como añadidas.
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
 * @param {string[]} [paths]
 * @returns {{ file: string, line: number, text: string }[]}
 */
export function collectAddedLines(diff, isIgnoredByConfig, paths = []) {
  /** @type {{ file: string, line: number, text: string }[]} */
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

    // El "+++" del encabezado ya se consumió arriba.
    if (raw.startsWith('+')) {
      if (file && !isExcluded(file, isIgnoredByConfig) && matchesPaths(file, paths)) {
        added.push({ file, line: lineNumber, text: raw.slice(1) })
      }
      lineNumber += 1
    }
  }

  return added
}

/**
 * ¿El archivo cae dentro de alguno de los paths? Un path puede ser un archivo
 * exacto o un directorio. Sin paths, todo pasa.
 * @param {string} file ruta relativa, separadores POSIX
 * @param {string[]} paths
 * @returns {boolean}
 */
export function matchesPaths(file, paths) {
  if (!paths || paths.length === 0) return true

  return paths.some((raw) => {
    const path = raw.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '')
    return path === '' || file === path || file.startsWith(`${path}/`)
  })
}

/**
 * Archivos candidatos: los versionados si hay git, si no los del filesystem.
 * @param {string[]} paths
 * @returns {string[]}
 */
function listFiles(paths = []) {
  const tracked = tryGit(['ls-files', '-z'])

  if (tracked !== null) {
    return tracked.split('\0').filter(Boolean)
  }

  const roots = paths.length > 0 ? paths : ['.']
  /** @type {string[]} */
  const found = []

  for (const root of roots) walk(root, found)

  return found
}

/**
 * @param {string} dir
 * @param {string[]} out
 */
function walk(dir, out) {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    // El path apunta a un archivo, no a un directorio.
    try {
      if (statSync(dir).isFile()) out.push(toPosix(dir))
    } catch {
      /* ruta inexistente */
    }
    return
  }

  for (const entry of entries) {
    if (entry.name === '.git') continue

    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.isFile()) out.push(toPosix(full))
  }
}

/**
 * @param {string} path
 * @returns {string}
 */
function toPosix(path) {
  const rel = relative(process.cwd(), path) || path
  return rel.split(sep).join('/')
}

/**
 * Todas las líneas de los archivos candidatos.
 * @param {(path: string) => boolean} isIgnoredByConfig
 * @param {string[]} [paths]
 * @returns {{ file: string, line: number, text: string }[]}
 */
export function collectAllLines(isIgnoredByConfig, paths = []) {
  /** @type {{ file: string, line: number, text: string }[]} */
  const lines = []

  for (const file of listFiles(paths)) {
    if (!file || isExcluded(file, isIgnoredByConfig)) continue
    if (!matchesPaths(file, paths)) continue

    let content
    try {
      content = readFileSync(file, 'utf8')
    } catch {
      continue // binario, symlink roto o archivo ausente en el working tree
    }

    // Binario que pasó los filtros de extensión.
    if (content.includes('\u0000')) continue

    content.split('\n').forEach((text, index) => {
      lines.push({ file, line: index + 1, text })
    })
  }

  return lines
}

/**
 * @param {{ mode: string, base?: string, paths?: string[] }} options
 * @param {(path: string) => boolean} isIgnoredByConfig
 * @returns {{ file: string, line: number, text: string }[]}
 */
export function collectLines(options, isIgnoredByConfig) {
  const paths = options.paths ?? []

  return options.mode === 'all'
    ? collectAllLines(isIgnoredByConfig, paths)
    : collectAddedLines(readDiff(options), isIgnoredByConfig, paths)
}
