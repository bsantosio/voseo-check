/**
 * Configuración opcional del repo consumidor: `voseo.config.json`.
 *
 * Es JSON y no un módulo a propósito. Un `.mjs` obligaría a resolver imports y
 * abriría la puerta a ejecutar código arbitrario del repo dentro del linter;
 * un JSON se lee, se valida y se termina.
 *
 * Forma:
 *   {
 *     "terms":  { "cachái": "entiendes" },   // suma términos propios
 *     "allow":  ["dale", "che"],             // quita términos del diccionario base
 *     "strict": true                          // falla el build en vez de avisar
 *   }
 */

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const CONFIG_FILE = 'voseo.config.json'

/**
 * @typedef {{ extraTerms: Map<string, string>, allow: Set<string>, strict: boolean | null }} VoseoConfig
 */

/**
 * @param {string} [cwd]
 * @returns {VoseoConfig}
 */
export function loadConfig(cwd = process.cwd()) {
  const empty = { extraTerms: new Map(), allow: new Set(), strict: null }
  const path = resolve(cwd, CONFIG_FILE)

  if (!existsSync(path)) return empty

  let parsed
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`${CONFIG_FILE} no es JSON válido: ${error.message}`)
  }

  const extraTerms = new Map()
  for (const [term, fix] of Object.entries(parsed.terms ?? {})) {
    if (typeof fix !== 'string' || !fix) {
      throw new Error(`${CONFIG_FILE}: el término «${term}» necesita una corrección de tipo string`)
    }
    extraTerms.set(term.toLowerCase(), fix)
  }

  return {
    extraTerms,
    allow: new Set((parsed.allow ?? []).map((term) => String(term).toLowerCase())),
    strict: typeof parsed.strict === 'boolean' ? parsed.strict : null,
  }
}
