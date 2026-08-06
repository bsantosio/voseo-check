/**
 * `--fix`: reescribe en disco los hallazgos de `kind: 'term'`, conservando
 * mayúsculas. Los enclíticos y el léxico se cuentan como omitidos.
 *
 * Por defecto corrige solo las líneas que el modo seleccionó; con `--all`,
 * el archivo entero.
 */

import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { detectInText, ESCAPE_HATCH } from './detect.mjs'

/**
 * Copia el patrón de mayúsculas del original sobre el reemplazo.
 * @param {string} original
 * @param {string} replacement
 * @returns {string}
 */
export function matchCase(original, replacement) {
  if (original === original.toUpperCase() && original !== original.toLowerCase()) {
    return replacement.toUpperCase()
  }

  if (original[0] === original[0]?.toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1)
  }

  return replacement
}

/**
 * Aplica los reemplazos de una sola línea.
 * @param {string} line
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string> }} options
 * @returns {{ line: string, applied: number, skipped: number }}
 */
function fixLine(line, options) {
  const allow = options.allow ?? new Set()

  if (line.includes(ESCAPE_HATCH)) return { line, applied: 0, skipped: 0 }

  const hits = detectInText(line, options).filter((hit) => !allow.has(hit.term.toLowerCase()))

  let next = line
  let applied = 0
  let skipped = 0

  for (const hit of hits) {
    if (hit.kind !== 'term') {
      skipped += 1
      continue
    }

    // Mismos límites que la detección: no reemplaza la forma cuando
    // aparece dentro de otra palabra.
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{M}])${escapeRegex(hit.term)}(?![\\p{L}\\p{M}])`,
      'gu',
    )

    let count = 0
    next = next.replace(pattern, (match) => {
      count += 1
      return matchCase(match, hit.fix)
    })
    applied += count
  }

  return { line: next, applied, skipped }
}

/**
 * @param {string} content
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string>, lines?: Set<number> }} [options]
 * @returns {{ content: string, applied: number, skipped: number }}
 */
export function fixContent(content, options = {}) {
  const only = options.lines
  let applied = 0
  let skipped = 0

  const lines = content.split('\n').map((line, index) => {
    if (only && !only.has(index + 1)) return line

    const result = fixLine(line, options)
    applied += result.applied
    skipped += result.skipped
    return result.line
  })

  return { content: lines.join('\n'), applied, skipped }
}

/**
 * ¿El contenido se puede reescribir sin destruirlo? Node sustituye por U+FFFD
 * cualquier byte que no sea UTF-8 válido, así que reescribir un archivo en
 * otra codificación perdería todos sus acentos.
 * @param {Buffer} buffer
 * @param {string} decoded
 * @returns {boolean}
 */
function isSafeToRewrite(buffer, decoded) {
  return !decoded.includes('\u0000') && Buffer.from(decoded, 'utf8').equals(buffer)
}

/**
 * @param {Map<string, Set<number>> | string[]} targets archivos, o archivo → líneas
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string>, root?: string }} [options]
 * @returns {{ changed: string[], applied: number, skipped: number, unreadable: string[] }}
 */
export function fixFiles(targets, options = {}) {
  /** @type {[string, Set<number> | undefined][]} */
  const entries = Array.isArray(targets)
    ? targets.map((file) => [file, undefined])
    : [...targets.entries()]

  const changed = []
  const unreadable = []
  let applied = 0
  let skipped = 0

  for (const [file, lines] of entries) {
    // Las rutas vienen relativas a la raíz del proyecto, no al cwd.
    const full = options.root ? resolve(options.root, file) : file

    // Escribir a través de un symlink modificaría su destino, que puede estar
    // fuera del proyecto.
    if (isSymlink(full)) {
      unreadable.push(file)
      continue
    }

    let buffer
    try {
      buffer = readFileSync(full)
    } catch {
      unreadable.push(file)
      continue
    }

    const original = buffer.toString('utf8')

    if (!isSafeToRewrite(buffer, original)) {
      unreadable.push(file)
      continue
    }

    const result = fixContent(original, { ...options, lines })
    applied += result.applied
    skipped += result.skipped

    if (result.content === original) continue

    try {
      writeFileSync(full, result.content, 'utf8')
      changed.push(file)
    } catch {
      unreadable.push(file)
    }
  }

  return { changed, applied, skipped, unreadable }
}

/**
 * @param {string} path
 * @returns {boolean}
 */
function isSymlink(path) {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
