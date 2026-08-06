/**
 * Configuración del repo consumidor. Toda opcional.
 *
 * Se busca en dos lugares, en orden:
 *
 *   1. `package.json` → clave `voseo`      (lo normal en un repo de Node)
 *   2. `voseo.config.json`                  (repos sin package.json: docs, Go, Python)
 *
 * No hay un dotfile propio a propósito. Una herramienta de este tamaño no
 * justifica sumar otro archivo a la raíz, así que las exclusiones viven en la
 * clave `ignore` junto al resto de la configuración.
 *
 * Es JSON y no un módulo, también a propósito: un `.mjs` obligaría a resolver
 * imports y abriría la puerta a ejecutar código arbitrario del repo dentro del
 * linter.
 *
 * Forma:
 *   {
 *     "ignore": ["docs/legacy/**", "CHANGELOG.md"],
 *     "terms":  { "cachái": "entiendes" },
 *     "allow":  ["dale"],
 *     "strict": true
 *   }
 */

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const CONFIG_FILE = 'voseo.config.json'
export const PACKAGE_KEY = 'voseo'

/**
 * @typedef {object} VoseoConfig
 * @property {string[]} ignore
 * @property {Map<string, string>} extraTerms
 * @property {Set<string>} allow
 * @property {boolean | null} strict
 * @property {string | null} source de dónde salió la configuración
 */

/** @returns {VoseoConfig} */
function empty() {
  return { ignore: [], extraTerms: new Map(), allow: new Set(), strict: null, source: null }
}

/**
 * @param {string} path
 * @param {string} label
 * @returns {any} JSON arbitrario: la validación de forma la hace normalize()
 */
function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`${label} no es JSON válido: ${error.message}`)
  }
}

/**
 * @param {string} [cwd]
 * @returns {VoseoConfig}
 */
export function loadConfig(cwd = process.cwd()) {
  const packagePath = resolve(cwd, 'package.json')

  if (existsSync(packagePath)) {
    const pkg = readJson(packagePath, 'package.json')
    if (pkg[PACKAGE_KEY]) {
      return normalize(pkg[PACKAGE_KEY], `package.json → "${PACKAGE_KEY}"`)
    }
  }

  const configPath = resolve(cwd, CONFIG_FILE)
  if (existsSync(configPath)) {
    return normalize(readJson(configPath, CONFIG_FILE), CONFIG_FILE)
  }

  return empty()
}

/**
 * @param {any} raw valor sin validar, recién salido del JSON
 * @param {string} source
 * @returns {VoseoConfig}
 */
function normalize(raw, source) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${source}: la configuración debe ser un objeto`)
  }

  const extraTerms = new Map()
  for (const [term, fix] of Object.entries(raw.terms ?? {})) {
    if (typeof fix !== 'string' || !fix) {
      throw new Error(`${source}: el término «${term}» necesita una corrección de tipo string`)
    }
    extraTerms.set(term.toLowerCase(), fix)
  }

  const ignore = raw.ignore ?? []
  if (!Array.isArray(ignore)) {
    throw new Error(`${source}: "ignore" debe ser un array de patrones`)
  }

  const allow = raw.allow ?? []
  if (!Array.isArray(allow)) {
    throw new Error(`${source}: "allow" debe ser un array de términos`)
  }

  return {
    ignore: ignore.map(String),
    extraTerms,
    allow: new Set(allow.map((term) => String(term).toLowerCase())),
    strict: typeof raw.strict === 'boolean' ? raw.strict : null,
    source,
  }
}
