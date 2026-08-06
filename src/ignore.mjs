/**
 * Matcher para la clave `ignore` de la configuración: subset de la sintaxis
 * de .gitignore.
 *
 * Soportado:
 *   docs/legacy/                  directorio completo
 *   *.generated.ts                glob en cualquier nivel
 *   docs/ **\/*.md                globstar
 *   !docs/legacy/ci.md            negación: re-incluye lo que una regla previa excluyó
 *
 * Reglas: gana la ÚLTIMA que matchea, igual que gitignore. Un patrón sin `/`
 * matchea en cualquier nivel; con `/` se ancla a la raíz del repo.
 */

/** Caracteres con significado en regex que hay que escapar tal cual. */
const REGEX_SPECIALS = /[.+^${}()|[\]\\]/g

/**
 * Convierte un patrón glob a fuente de regex.
 * El orden importa: los placeholders evitan que el `*` simple pise al `**`.
 * @param {string} glob
 * @returns {string}
 */
function globToRegexSource(glob) {
  return glob
    .replace(REGEX_SPECIALS, '\\$&')
    .replace(/\*\*\//g, '\u0000SLASH\u0000')
    .replace(/\*\*/g, '\u0000ANY\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/\u0000SLASH\u0000/g, '(?:.*/)?')
    .replace(/\u0000ANY\u0000/g, '.*')
}

/**
 * @param {string} line
 * @returns {{ negated: boolean, regex: RegExp } | null}
 */
function compileRule(line) {
  let pattern = line.trim()
  if (!pattern || pattern.startsWith('#')) return null

  const negated = pattern.startsWith('!')
  if (negated) pattern = pattern.slice(1)

  // "docs/legacy/" excluye el directorio entero.
  const isDirectory = pattern.endsWith('/')
  if (isDirectory) pattern = pattern.slice(0, -1)

  // Un patrón anclado empieza en la raíz; uno suelto matchea en cualquier nivel.
  const anchored = pattern.includes('/')
  pattern = pattern.replace(/^\//, '')

  const source = collapseWildcards(globToRegexSource(pattern))
  const prefix = anchored ? '^' : '^(?:.*/)?'
  const suffix = isDirectory ? '/.*$' : '(?:/.*)?$'

  return { negated, regex: new RegExp(`${prefix}${source}${suffix}`) }
}

/**
 * Comodines adyacentes producen backtracking exponencial (`.*a.*a.*a…`), y los
 * patrones vienen del repositorio escaneado. Colapsarlos preserva el lenguaje
 * que reconocen y acota el costo.
 * @param {string} source
 * @returns {string}
 */
function collapseWildcards(source) {
  let previous
  let collapsed = source

  do {
    previous = collapsed
    collapsed = collapsed
      .replace(/\(\?:\.\*\/\)\?\(\?:\.\*\/\)\?/g, '(?:.*/)?')
      .replace(/\.\*\.\*/g, '.*')
      .replace(/\.\*\(\?:\.\*\/\)\?/g, '.*')
      .replace(/\(\?:\.\*\/\)\?\.\*/g, '.*')
  } while (collapsed !== previous)

  return collapsed
}

/**
 * @param {string[]} patterns
 * @returns {(file: string) => boolean} predicado: ¿este archivo está ignorado?
 */
export function compileIgnore(patterns = []) {
  const rules = /** @type {{ negated: boolean, regex: RegExp }[]} */ (
    patterns.map(compileRule).filter(Boolean)
  )

  if (rules.length === 0) return () => false

  return (file) => {
    let ignored = false
    // Gana la última regla que matchea, para que `!` pueda re-incluir.
    for (const { negated, regex } of rules) {
      if (regex.test(file)) ignored = !negated
    }
    return ignored
  }
}
