/**
 * Detección pura: texto entra, hallazgos salen.
 *
 * Este módulo no toca git, ni el filesystem, ni process. Eso vive en
 * `sources.mjs` y `cli.mjs`. La separación existe para que los tests prueben
 * la detección real en vez de una réplica de la lógica, que es como se cuelan
 * las regresiones silenciosas.
 */

import {
  CASE_SENSITIVE_TERMS,
  FIX_BY_TERM,
  VOSEO_CLITICO_PATTERN,
  VOSEO_PATTERN,
  resolveCliticoFix,
} from './terms.mjs'

/** Comentario que desactiva el chequeo en una línea puntual. */
export const ESCAPE_HATCH = 'voseo-ok'

/**
 * `kind` decide qué puede corregirse solo:
 *
 *   'term'   — reemplazo directo palabra por palabra (tenés → tienes) voseo-ok
 *   'clitic' — imperativo + enclítico, NO automatizable: la corrección depende
 *              del irregular ("hacelo" es "hazlo", no "hácelo") y la tilde voseo-ok
 *              que el neutro agrega. `--fix` los deja intactos.
 *
 * @typedef {{ term: string, fix: string, kind: 'term' | 'clitic' }} Hit
 * @typedef {{ file: string, line: number, text: string }} SourceLine
 * @typedef {{ file: string, line: number, term: string, fix: string, kind: string, snippet: string }} Finding
 */

/**
 * Términos voseantes de una línea suelta.
 * @param {string} text
 * @param {{ extraTerms?: Map<string, string> }} [options]
 * @returns {Hit[]}
 */
export function detectInText(text, options = {}) {
  if (text.includes(ESCAPE_HATCH)) return []

  /** @type {Hit[]} */
  const hits = []
  const { extraTerms } = options

  for (const match of text.matchAll(VOSEO_PATTERN)) {
    const term = match[0]
    const lower = term.toLowerCase()

    // "SOS" en mayúscula es un acrónimo legítimo, no voseo.
    if (CASE_SENSITIVE_TERMS.has(lower) && term !== lower) continue

    // El término salió de VOSEO_PATTERN, que se construye desde este mismo
    // mapa, así que la entrada existe; el ?? es para el tipo, no para el flujo.
    hits.push({ term, fix: FIX_BY_TERM.get(lower) ?? '', kind: 'term' })
  }

  for (const match of text.matchAll(VOSEO_CLITICO_PATTERN)) {
    const [term, stem, clitico] = match
    const fix = resolveCliticoFix(stem.toLowerCase(), clitico.toLowerCase())

    if (fix) hits.push({ term, fix, kind: 'clitic' })
  }

  // Términos que sumó el repo consumidor por configuración.
  if (extraTerms?.size) {
    for (const [term, fix] of extraTerms) {
      const pattern = new RegExp(`(?<![\\p{L}\\p{M}])${escapeRegex(term)}(?![\\p{L}\\p{M}])`, 'giu')
      for (const match of text.matchAll(pattern)) hits.push({ term: match[0], fix, kind: 'term' })
    }
  }

  return hits
}

/**
 * @param {SourceLine[]} lines
 * @param {{ extraTerms?: Map<string, string> }} [options]
 * @returns {Finding[]}
 */
export function detectInLines(lines, options = {}) {
  const findings = []

  for (const { file, line, text } of lines) {
    const snippet = text.trim()

    for (const { term, fix, kind } of detectInText(text, options)) {
      findings.push({ file, line, term, fix, kind, snippet })
    }
  }

  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
