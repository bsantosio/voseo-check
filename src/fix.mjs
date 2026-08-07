/**
 * `--fix`: reescribe en disco los hallazgos de `kind: 'term'`, conservando
 * mayúsculas. Los enclíticos y el léxico se cuentan como pendientes.
 *
 * Por defecto corrige solo las líneas que el modo seleccionó; con `--all`,
 * el archivo entero.
 *
 * Nunca escribe cuando no puede garantizar el resultado: si el archivo tiene
 * cambios sin indexar (las coordenadas del diff describirían otro contenido),
 * si no es UTF-8, o si la ruta sale del proyecto. Cada omisión lleva su motivo.
 */

import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

import { detectInText, ESCAPE_HATCH } from './detect.mjs'

/**
 * @typedef {'dirty' | 'symlink' | 'hardlink' | 'outside' | 'unreadable' | 'not-utf8' | 'write-failed'} SkipReason
 * @typedef {{ file: string, reason: SkipReason }} Skipped
 */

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
 * Aplica los reemplazos de una línea.
 *
 * Trabaja sobre la forma NFC porque el detector devuelve los términos
 * normalizados: buscarlos dentro de una línea NFD no encontraría nada. Una
 * línea corregida queda, por lo tanto, en NFC.
 *
 * @param {string} line
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string> }} options
 * @returns {{ line: string, applied: number, pending: number }}
 */
function fixLine(line, options) {
  const allow = options.allow ?? new Set()

  if (line.includes(ESCAPE_HATCH)) return { line, applied: 0, pending: 0 }

  const hits = detectInText(line, options).filter((hit) => !allow.has(hit.term.toLowerCase()))

  if (hits.length === 0) return { line, applied: 0, pending: 0 }

  let next = line.normalize('NFC')
  let applied = 0
  let pending = 0

  for (const hit of hits) {
    if (hit.kind !== 'term') {
      pending += 1
      continue
    }

    // Mismos límites que la detección: no reemplaza la forma cuando
    // aparece dentro de otra palabra.
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{M}])${escapeRegex(hit.term)}(?![\\p{L}\\p{M}])`,
      'gu',
    )

    next = next.replace(pattern, (match) => {
      applied += 1
      return matchCase(match, hit.fix)
    })
  }

  return { line: next, applied, pending }
}

/**
 * @param {string} content
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string>, lines?: Set<number> }} [options]
 * @returns {{ content: string, applied: number, pending: number }}
 */
export function fixContent(content, options = {}) {
  const only = options.lines
  let applied = 0
  let pending = 0

  const lines = content.split('\n').map((line, index) => {
    if (only && !only.has(index + 1)) return line

    const result = fixLine(line, options)
    applied += result.applied
    pending += result.pending
    return result.line
  })

  return { content: lines.join('\n'), applied, pending }
}

/**
 * Node reemplaza por U+FFFD cualquier byte que no sea UTF-8 válido, así que
 * reescribir un archivo en otra codificación perdería sus acentos.
 * @param {Buffer} buffer
 * @param {string} decoded
 * @returns {boolean}
 */
function isUtf8(buffer, decoded) {
  return !decoded.includes('\u0000') && Buffer.from(decoded, 'utf8').equals(buffer)
}

/**
 * ¿La ruta resuelta sigue dentro del proyecto? Comprueba el DIRECTORIO con
 * `realpath`: un enlace en cualquier tramo intermedio saca la escritura del
 * árbol aunque el último componente sea un archivo común.
 * @param {string} full
 * @param {string} root
 * @returns {boolean}
 */
function isInsideProject(full, root) {
  try {
    const rel = relative(realpathSync(root), realpathSync(dirname(full)))
    return rel === '' || !rel.startsWith('..')
  } catch {
    return false
  }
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
 * @param {Map<string, Set<number>> | string[]} targets archivos, o archivo → líneas
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string>, root?: string, dirty?: Set<string> }} [options]
 * @returns {{ changed: string[], applied: number, pending: number, skipped: Skipped[] }}
 */
export function fixFiles(targets, options = {}) {
  /** @type {[string, Set<number> | undefined][]} */
  const entries = Array.isArray(targets)
    ? targets.map((file) => [file, undefined])
    : [...targets.entries()]

  const root = options.root ?? process.cwd()
  const dirty = options.dirty ?? new Set()

  /** @type {string[]} */
  const changed = []
  /** @type {Skipped[]} */
  const skipped = []
  let applied = 0
  let pending = 0

  for (const [file, lines] of entries) {
    // Las coordenadas vienen del índice; con cambios sin indexar el archivo en
    // disco es otro y se corregiría la línea equivocada.
    if (lines && dirty.has(file)) {
      skipped.push({ file, reason: 'dirty' })
      continue
    }

    const full = resolve(root, file)

    if (isSymlink(full)) {
      skipped.push({ file, reason: 'symlink' })
      continue
    }

    if (!isInsideProject(full, root)) {
      skipped.push({ file, reason: 'outside' })
      continue
    }

    // Un enlace duro comparte inodo: escribirlo modifica también su otro
    // nombre, que puede estar fuera del proyecto.
    try {
      if (lstatSync(full).nlink > 1) {
        skipped.push({ file, reason: 'hardlink' })
        continue
      }
    } catch {
      skipped.push({ file, reason: 'unreadable' })
      continue
    }

    let buffer
    try {
      buffer = readFileSync(full)
    } catch {
      skipped.push({ file, reason: 'unreadable' })
      continue
    }

    const original = buffer.toString('utf8')

    if (!isUtf8(buffer, original)) {
      skipped.push({ file, reason: 'not-utf8' })
      continue
    }

    const result = fixContent(original, { ...options, lines })
    pending += result.pending

    if (result.content === original) continue

    try {
      writeFileSync(full, result.content, 'utf8')
    } catch {
      skipped.push({ file, reason: 'write-failed' })
      continue
    }

    // Solo cuenta lo que llegó al disco.
    applied += result.applied
    changed.push(file)
  }

  return { changed, applied, pending, skipped }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
