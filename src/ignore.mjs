/**
 * Matcher de patrones de exclusión — subset de la sintaxis de .gitignore.
 *
 * Los patrones vienen de la clave `ignore` de la configuración, no de un
 * archivo propio: una herramienta de este tamaño no justifica sumar otro
 * dotfile a la raíz del repo.
 *
 * Se implementa a mano en vez de usar `git check-ignore` porque ese comando
 * resuelve contra .gitignore reales y no acepta reglas arbitrarias para paths
 * ya versionados, que es justo el caso de uso aquí.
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

  const source = globToRegexSource(pattern)
  const prefix = anchored ? '^' : '^(?:.*/)?'
  const suffix = isDirectory ? '/.*$' : '(?:/.*)?$'

  return { negated, regex: new RegExp(`${prefix}${source}${suffix}`) }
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
