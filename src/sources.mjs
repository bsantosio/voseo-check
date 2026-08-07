/**
 * Obtención de las líneas a revisar: selección de modo y lectura de archivos.
 */

import { execFileSync } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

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

/** @type {string | null} */
let cachedRoot = null

/**
 * Raíz del repositorio. Se calcula sin pasar por `git()` para no entrar en
 * recursión, y se cachea porque no cambia durante la corrida.
 * @returns {string}
 */
function resolveRoot() {
  if (cachedRoot !== null) return cachedRoot

  try {
    cachedRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    cachedRoot = process.cwd()
  }

  return cachedRoot
}

/**
 * Todo git corre desde la raíz: desde un subdirectorio, `ls-files` y `diff`
 * solo verían ese subárbol y las rutas quedarían relativas al cwd.
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync('git', args, {
    cwd: resolveRoot(),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

/**
 * Raíz del repositorio, o el cwd si no hay git. Todo lo demás se resuelve
 * contra esto: git devuelve rutas relativas a la raíz, no al cwd, así que
 * ejecutar desde un subdirectorio rompería la lectura de archivos.
 * @returns {string}
 */
export function projectRoot() {
  return resolveRoot()
}

/**
 * Sondeo: devuelve null en lugar de lanzar, y silencia stderr.
 * @param {string[]} args
 * @returns {string | null}
 */
function tryGit(args) {
  try {
    return execFileSync('git', args, {
      cwd: resolveRoot(),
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
 * Error con una explicación accionable cuando la base no se puede resolver.
 * Es el caso de un checkout superficial sin `fetch-depth: 0`.
 */
export class BaseNotReachableError extends Error {
  /** @param {string} base */
  constructor(base) {
    super(
      `no se encontró la referencia «${base}».\n` +
        '  En GitHub Actions, agrega fetch-depth: 0 al paso de checkout.\n' +
        `  En local, trae la rama con: git fetch origin ${base.replace(/^origin\//, '')}`,
    )
    this.name = 'BaseNotReachableError'
  }
}

/**
 * Archivos con un merge sin resolver. Git los deja fuera del diff, así que en
 * los modos de diff no se revisan: informarlo evita afirmar que están limpios.
 * @returns {string[]}
 */
export function unmergedFiles() {
  const output = tryGit(['diff', '--name-only', '--diff-filter=U', '-z'])
  return output ? [...new Set(output.split('\0').filter(Boolean))] : []
}

/**
 * Diff del modo pedido. `--unified=0` evita que las líneas de contexto se
 * cuenten como añadidas.
 * @param {{ mode: string, base?: string }} options
 * @returns {string}
 */
function readDiff({ mode, base }) {
  // Los -c fijan el formato del encabezado: sin ellos, core.quotePath escapa en
  // octal los paths no ASCII y los prefijos configurables cambian el `b/`.
  const config = [
    '-c', 'core.quotePath=false',
    '-c', 'diff.mnemonicPrefix=false',
    '-c', 'diff.noprefix=false',
    // Sin esto, desde un subdirectorio git emite rutas relativas al cwd y se
    // resolverían contra la raíz: otro archivo.
    '-c', 'diff.relative=false',
  ]
  // `--text` fuerza el diff textual: un `.gitattributes` con `-diff` haría que
  // git informe "Binary files differ" y la revisión no vería una sola línea.
  const common = [
    '--unified=0',
    '--no-color',
    '--text',
    '--diff-filter=ACMR',
    '--src-prefix=a/',
    '--dst-prefix=b/',
  ]

  if (mode !== 'staged' && base) {
    if (!tryGit(['rev-parse', '--verify', '--quiet', `${base}^{commit}`])) {
      throw new BaseNotReachableError(base)
    }
    if (!tryGit(['merge-base', base, 'HEAD'])) {
      throw new BaseNotReachableError(base)
    }
  }

  const args =
    mode === 'staged'
      ? [...config, 'diff', '--cached', ...common]
      : [...config, 'diff', `${base}...HEAD`, ...common]

  return git(args)
}

/**
 * Git entrecomilla el path al estilo C cuando contiene `"`, `\\`, tabulador o
 * salto de línea. `core.quotePath=false` solo evita el escape octal de los
 * caracteres no ASCII, así que el resto hay que deshacerlo aquí.
 * @param {string} path
 * @returns {string}
 */
export function unquotePath(path) {
  if (!path.startsWith('"') || !path.endsWith('"')) return path

  const body = path.slice(1, -1)
  let result = ''

  for (let i = 0; i < body.length; i += 1) {
    if (body[i] !== '\\') {
      result += body[i]
      continue
    }

    const next = body[i + 1]
    i += 1

    /** @type {Record<string, string>} */
    const simple = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', a: '\x07', b: '\b', f: '\f', v: '\v' }

    if (next in simple) {
      result += simple[next]
      continue
    }

    // Escape octal de tres dígitos.
    if (next >= '0' && next <= '7') {
      const octal = body.slice(i, i + 3)
      result += String.fromCharCode(parseInt(octal, 8))
      i += 2
      continue
    }

    result += next
  }

  return result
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
  // Cuántas líneas añadidas quedan por consumir en el hunk actual. Fuera de un
  // hunk vale 0, y ahí un "+++" es encabezado; dentro, es contenido.
  let remaining = 0
  let sawOldHeader = false

  for (const raw of diff.split('\n')) {
    if (remaining === 0) {
      if (raw.startsWith('diff --git ')) {
        file = ''
        sawOldHeader = false
        continue
      }

      if (raw.startsWith('--- ')) {
        sawOldHeader = true
        continue
      }

      // Solo es encabezado si viene inmediatamente después del "---".
      if (sawOldHeader && raw.startsWith('+++ ')) {
        const path = unquotePath(raw.slice(4).replace(/\t$/, ''))
        file = path === '/dev/null' ? '' : path.replace(/^b\//, '')
        sawOldHeader = false
        continue
      }

      sawOldHeader = false

      const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(raw)
      if (hunk) {
        lineNumber = Number(hunk[1])
        remaining = hunk[2] === undefined ? 1 : Number(hunk[2])
        continue
      }

      continue
    }

    if (raw.startsWith('+')) {
      if (file && !isExcluded(file, isIgnoredByConfig) && matchesPaths(file, paths)) {
        added.push({ file, line: lineNumber, text: raw.slice(1) })
      }
      lineNumber += 1
      remaining -= 1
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
    const path = normalizePath(raw)
    return path === '' || file === path || file.startsWith(`${path}/`)
  })
}

/**
 * Lleva un argumento de ruta a la forma que usan los paths del repo:
 * separadores POSIX, sin `./` inicial, sin barra final. "." y "./" quedan
 * en cadena vacía, que abarca todo.
 * @param {string} raw
 * @returns {string}
 */
export function normalizePath(raw) {
  // Las rutas del repositorio son relativas a la raíz, así que un argumento
  // escrito desde un subdirectorio hay que llevarlo a esa misma referencia.
  const absolute = resolve(process.cwd(), raw)
  const fromRoot = relative(resolveRoot(), absolute)

  return fromRoot.split(sep).join('/').replace(/\/$/, '')
}

/**
 * Archivos candidatos: los versionados si hay git, si no los del filesystem.
 * @param {string[]} paths
 * @returns {string[]}
 */
function listFiles(paths = []) {
  // `--others --exclude-standard` suma lo que todavía no está versionado sin
  // desobedecer .gitignore, para que un archivo nuevo no pase inadvertido.
  const tracked = tryGit(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])

  if (tracked !== null) {
    return [...new Set(tracked.split('\0').filter(Boolean))]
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
 * @returns {boolean}
 */
export function isSymlink(path) {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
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
  const root = projectRoot()
  /** @type {{ file: string, line: number, text: string }[]} */
  const lines = []

  for (const file of listFiles(paths)) {
    if (!file || isExcluded(file, isIgnoredByConfig)) continue
    if (!matchesPaths(file, paths)) continue
    // Un symlink puede apuntar fuera del proyecto: se lista, no se sigue.
    if (isSymlink(resolve(root, file))) continue

    let content
    try {
      content = readFileSync(resolve(root, file), 'utf8')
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
