/**
 * Lector de `.voseoignore` — subset de la sintaxis de .gitignore.
 *
 * Se implementa a mano en vez de usar `git check-ignore` porque ese comando
 * resuelve contra .gitignore reales y no acepta un archivo de reglas arbitrario
 * para paths ya versionados, que es justo el caso de uso acá.
 *
 * Soportado:
 *   # comentario                  línea ignorada (también las vacías)
 *   docs/legacy/                  directorio completo
 *   *.generated.ts                glob en cualquier nivel
 *   .agents/skills/ **\/*.md      globstar
 *   !docs/legacy/ci.md            negación: re-incluye lo que una regla previa excluyó
 *
 * Reglas: gana la ÚLTIMA que matchea, igual que gitignore. Un patrón sin `/`
 * matchea en cualquier nivel; con `/` se ancla a la raíz del repo.
 */

import { readFileSync } from 'node:fs'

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
 * @param {string} path ruta del archivo de reglas
 * @returns {(file: string) => boolean} predicado: ¿este archivo está ignorado?
 */
export function loadIgnore(path = '.voseoignore') {
  let content
  try {
    content = readFileSync(path, 'utf8')
  } catch {
    return () => false // sin archivo de reglas no se ignora nada
  }

  const rules = content.split('\n').map(compileRule).filter(Boolean)

  return (file) => {
    let ignored = false
    // Gana la última regla que matchea, para que `!` pueda re-incluir.
    for (const { negated, regex } of rules) {
      if (regex.test(file)) ignored = !negated
    }
    return ignored
  }
}
