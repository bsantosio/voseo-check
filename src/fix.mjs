/**
 * `--fix`: reescribe en disco los hallazgos de `kind: 'term'`, conservando
 * mayúsculas. Los enclíticos se cuentan como omitidos y no se tocan.
 *
 * Opera sobre el archivo completo, no solo sobre las líneas del diff.
 */

import { readFileSync, writeFileSync } from 'node:fs'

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
 * @param {string} content
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string> }} [options]
 * @returns {{ content: string, applied: number, skipped: number }}
 */
export function fixContent(content, options = {}) {
  const allow = options.allow ?? new Set()
  let applied = 0
  let skipped = 0

  const lines = content.split('\n').map((line) => {
    if (line.includes(ESCAPE_HATCH)) return line

    const hits = detectInText(line, options).filter(
      (hit) => !allow.has(hit.term.toLowerCase()),
    )

    if (hits.length === 0) return line

    let next = line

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

      const before = next
      next = next.replace(pattern, (match) => matchCase(match, hit.fix))
      if (next !== before) applied += 1
    }

    return next
  })

  return { content: lines.join('\n'), applied, skipped }
}

/**
 * @param {string[]} files
 * @param {{ extraTerms?: Map<string, string>, allow?: Set<string> }} [options]
 * @returns {{ changed: string[], applied: number, skipped: number }}
 */
export function fixFiles(files, options = {}) {
  const changed = []
  let applied = 0
  let skipped = 0

  for (const file of files) {
    let original
    try {
      original = readFileSync(file, 'utf8')
    } catch {
      continue
    }

    const result = fixContent(original, options)
    applied += result.applied
    skipped += result.skipped

    if (result.content !== original) {
      writeFileSync(file, result.content, 'utf8')
      changed.push(file)
    }
  }

  return { changed, applied, skipped }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
