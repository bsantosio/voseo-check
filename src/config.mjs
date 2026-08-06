/**
 * Configuración del repo, toda opcional.
 *
 * Se lee de `package.json` → clave `voseo`; si no está, de `voseo.config.json`.
 *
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
 * @property {string | null} source archivo del que se leyó, o null
 */

/** @returns {VoseoConfig} */
function empty() {
  return { ignore: [], extraTerms: new Map(), allow: new Set(), strict: null, source: null }
}

/**
 * @param {string} path
 * @param {string} label
 * @returns {any}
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
 * Valida la forma y normaliza a VoseoConfig.
 * @param {any} raw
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
