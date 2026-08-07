/**
 * Matcher para la clave `ignore` de la configuración: subset de la sintaxis
 * de .gitignore.
 *
 * No usa expresiones regulares. Los patrones vienen del repositorio que se
 * escanea, y traducir globs a regex hace que `*a*a*a…` provoque backtracking
 * catastrófico. Este matcher recorre patrón y ruta con dos punteros, así que
 * el costo está acotado por el tamaño de la entrada.
 *
 * Soportado:
 *   docs/legacy/                  directorio completo
 *   *.generated.ts                glob en cualquier nivel
 *   docs/ **\/*.md                globstar
 *   !docs/legacy/ci.md            negación: re-incluye lo que una regla previa excluyó
 *
 * Gana la ÚLTIMA regla que matchea, igual que gitignore. Un patrón sin `/`
 * matchea en cualquier nivel; con `/` se ancla a la raíz.
 */

/**
 * Compara un segmento de ruta (sin `/`) contra un patrón con `*` y `?`.
 *
 * Two-pointer con un único punto de retroceso: ante un desajuste se vuelve al
 * último `*` y se le cede un carácter más. Cada carácter de la ruta se
 * consume a lo sumo una vez por `*`, sin ramificación exponencial.
 *
 * @param {string} pattern
 * @param {string} text
 * @returns {boolean}
 */
export function matchSegment(pattern, text) {
  let p = 0
  let t = 0
  let starPattern = -1
  let starText = 0

  while (t < text.length) {
    if (p < pattern.length && pattern[p] === '*') {
      starPattern = p
      starText = t
      p += 1
    } else if (p < pattern.length && (pattern[p] === '?' || pattern[p] === text[t])) {
      p += 1
      t += 1
    } else if (starPattern !== -1) {
      p = starPattern + 1
      starText += 1
      t = starText
    } else {
      return false
    }
  }

  while (p < pattern.length && pattern[p] === '*') p += 1

  return p === pattern.length
}

/**
 * Compara la ruta completa segmento a segmento. `**` consume cero o más
 * segmentos; se resuelve con el mismo retroceso acotado que `matchSegment`.
 *
 * @param {string[]} pattern segmentos del patrón
 * @param {string[]} path segmentos de la ruta
 * @returns {boolean}
 */
export function matchSegments(pattern, path) {
  let p = 0
  let t = 0
  let starPattern = -1
  let starText = 0

  while (t < path.length) {
    if (p < pattern.length && pattern[p] === '**') {
      starPattern = p
      starText = t
      p += 1
    } else if (p < pattern.length && matchSegment(pattern[p], path[t])) {
      p += 1
      t += 1
    } else if (starPattern !== -1) {
      p = starPattern + 1
      starText += 1
      t = starText
    } else {
      return false
    }
  }

  // Un `**` final exige al menos un segmento por consumir: `a/**` cubre lo que
  // hay dentro de `a`, no `a` mismo. En cambio `a/**/b` sí admite cero, y ahí
  // el `**` ya quedó atrás.
  if (p === pattern.length - 1 && pattern[p] === '**') return false

  while (p < pattern.length && pattern[p] === '**') p += 1

  return p === pattern.length
}

/**
 * @typedef {{ negated: boolean, segments: string[], anchored: boolean, directory: boolean }} Rule
 */

/**
 * @param {string} line
 * @returns {Rule | null}
 */
function compileRule(line) {
  let pattern = line.trim()
  if (!pattern || pattern.startsWith('#')) return null

  const negated = pattern.startsWith('!')
  if (negated) pattern = pattern.slice(1)

  // "docs/legacy/" excluye el directorio entero.
  const directory = pattern.endsWith('/')
  if (directory) pattern = pattern.slice(0, -1)

  // Un patrón anclado empieza en la raíz; uno suelto matchea en cualquier nivel.
  const anchored = pattern.includes('/')
  pattern = pattern.replace(/^\//, '')

  if (!pattern) return null

  return { negated, segments: pattern.split('/'), anchored, directory }
}

/**
 * @param {Rule} rule
 * @param {string} file
 * @returns {boolean}
 */
function matches(rule, file) {
  const path = file.split('/')

  // Un patrón sin `/` puede aparecer en cualquier nivel.
  const starts = rule.anchored ? [0] : path.map((_, index) => index)

  for (const start of starts) {
    const tail = path.slice(start)

    // El patrón puede describir el archivo entero o, si describe un directorio
    // intermedio, todo lo que cuelga de él: gitignore excluye el subárbol.
    // `docs/legacy/` con barra exige que sea un directorio, así que nunca
    // alcanza al archivo cuyo nombre completo coincide.
    const shortest = rule.directory ? 1 : tail.length
    const longest = rule.directory ? tail.length - 1 : tail.length

    for (let end = shortest; end <= longest; end += 1) {
      if (matchSegments(rule.segments, tail.slice(0, end))) return true
    }

    if (!rule.directory) {
      for (let end = 1; end < tail.length; end += 1) {
        if (matchSegments(rule.segments, tail.slice(0, end))) return true
      }
    }
  }

  return false
}

/**
 * @param {string[]} patterns
 * @returns {(file: string) => boolean} predicado: ¿este archivo está ignorado?
 */
export function compileIgnore(patterns = []) {
  const rules = /** @type {Rule[]} */ (patterns.map(compileRule).filter(Boolean))

  if (rules.length === 0) return () => false

  return (file) => {
    let ignored = false
    // Gana la última regla que matchea, para que `!` pueda re-incluir.
    for (const rule of rules) {
      if (matches(rule, file)) ignored = !rule.negated
    }
    return ignored
  }
}
