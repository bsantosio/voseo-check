/**
 * API pública, para usar el detector desde otra herramienta sin pasar por el
 * CLI (un editor, un bot de review, otro linter).
 */

export { detectInText, detectInLines, ESCAPE_HATCH } from './detect.mjs'
export { fixContent, fixFiles, matchCase } from './fix.mjs'
export { loadConfig, CONFIG_FILE, PACKAGE_KEY } from './config.mjs'
export { compileIgnore } from './ignore.mjs'
export {
  collectLines,
  collectAddedLines,
  collectAllLines,
  detectMode,
  isExcluded,
  matchesPaths,
} from './sources.mjs'
export { VOSEO_TERMS, FIX_BY_TERM } from './terms.mjs'
