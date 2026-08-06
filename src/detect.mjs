/**
 * Detección: texto entra, hallazgos salen. Sin git ni filesystem.
 */

import {
  ADVICE_TERMS,
  CASE_SENSITIVE_TERMS,
  FIX_BY_TERM,
  VOSEO_CLITICO_PATTERN,
  VOSEO_PATTERN,
  resolveCliticoFix,
} from './terms.mjs'

/** Comentario que desactiva el chequeo en una línea puntual. */
export const ESCAPE_HATCH = 'voseo-ok'

/**
 * `kind` marca qué admite corrección automática. Solo `'term'` lo aplica
 * `--fix`; los otros dos se reportan y se dejan al autor:
 *
 *   'term'   — reemplazo palabra por palabra
 *   'clitic' — imperativo + enclítico, la forma neutra no se deriva
 *   'advice' — la sugerencia es una indicación, no un reemplazo
 *
 * @typedef {{ term: string, fix: string, kind: 'term' | 'clitic' | 'advice' }} Hit
 * @typedef {{ file: string, line: number, text: string }} SourceLine
 * @typedef {{ file: string, line: number, term: string, fix: string, kind: string, snippet: string }} Finding
 */

/**
 * El diccionario está en NFC. Sin normalizar, el mismo texto en NFD (habitual
 * en macOS) no matchea ninguna forma acentuada.
 * @param {string} text
 * @returns {string}
 */
function normalize(text) {
  return text.normalize('NFC')
}

/**
 * Términos voseantes de una línea suelta.
 * @param {string} raw
 * @param {{ extraTerms?: Map<string, string> }} [options]
 * @returns {Hit[]}
 */
export function detectInText(raw, options = {}) {
  if (raw.includes(ESCAPE_HATCH)) return []

  const text = normalize(raw)
  /** @type {Hit[]} */
  const hits = []
  const { extraTerms } = options

  for (const match of text.matchAll(VOSEO_PATTERN)) {
    const term = match[0]
    const lower = term.toLowerCase()

    // "SOS" en mayúscula es un acrónimo legítimo, no voseo.
    if (CASE_SENSITIVE_TERMS.has(lower) && term !== lower) continue

    const kind = ADVICE_TERMS.has(lower) ? 'advice' : 'term'
    hits.push({ term, fix: FIX_BY_TERM.get(lower) ?? '', kind })
  }

  for (const match of text.matchAll(VOSEO_CLITICO_PATTERN)) {
    const [term, stem, clitico] = match
    const fix = resolveCliticoFix(stem.toLowerCase(), clitico.toLowerCase())

    if (fix) hits.push({ term, fix, kind: 'clitic' })
  }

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
