/**
 * Salida en texto y en JSON. Sin `--strict`, el exit code es 0 aunque haya
 * hallazgos.
 */

/**
 * GitHub Actions interpreta cualquier `::` de stdout como un comando de
 * workflow, así que el texto del repositorio se neutraliza antes de imprimirlo.
 * @param {string} value
 * @returns {string}
 */
function neutralize(value) {
  return value.replace(/::/g, ': :').replace(/[\r\n]+/g, ' ')
}

/**
 * Escapa una propiedad de anotación: las comas y los dos puntos delimitan la
 * lista de propiedades.
 * @param {string} value
 * @returns {string}
 */
function escapeProperty(value) {
  return value
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A')
    .replace(/:/g, '%3A')
    .replace(/,/g, '%2C')
}

/**
 * @param {import('./detect.mjs').Finding[]} findings
 * @param {{ strict: boolean, github: boolean, quiet: boolean, mode: string }} options
 * @returns {number} exit code
 */
export function report(findings, { strict, github, quiet, mode }) {
  const scope = mode === 'all' ? 'el repositorio' : 'las líneas añadidas'

  if (findings.length === 0) {
    if (!quiet) console.log(`✅ Sin voseo argentino en ${scope}.`)
    return 0
  }

  const severity = strict ? 'error' : 'warning'
  const icon = strict ? '❌' : '⚠️'

  console.log(`${icon} ${findings.length} posible(s) voseo(s) argentino(s):\n`)

  for (const { file, line, term, fix, snippet } of findings) {
    console.log(`  ${neutralize(file)}:${line}  «${neutralize(term)}» → ${neutralize(fix)}`)
    console.log(`    ${neutralize(snippet.slice(0, 120))}`)

    if (github) {
      const title = escapeProperty('Voseo argentino')
      console.log(
        `::${severity} file=${escapeProperty(file)},line=${line},title=${title}::` +
          `«${neutralize(term)}» → usa «${neutralize(fix)}» (tuteo neutro)`,
      )
    }
  }

  const fixable = findings.filter((finding) => finding.kind === 'term').length

  if (fixable > 0) {
    console.log(`\n  ${fixable} de ${findings.length} se corrigen con --fix.`)
  } else {
    console.log('\n  Ninguno se corrige solo: requieren reescritura del autor.')
  }

  console.log(
    '\n  Variedad objetivo: español neutro, tuteo.' +
      '\n  Falso positivo? Agrégalo a "allow" en la configuración,' +
      '\n  o escribe voseo-ok al final de la línea para saltarla.\n',
  )

  return strict ? 1 : 0
}

/**
 * Salida en JSON.
 * @param {import('./detect.mjs').Finding[]} findings
 * @param {{ strict: boolean, selection: { mode: string, base?: string, paths?: string[] } }} options
 * @returns {number} exit code
 */
export function reportJson(findings, { strict, selection }) {
  console.log(
    JSON.stringify(
      {
        mode: selection.mode,
        base: selection.base ?? null,
        paths: selection.paths ?? [],
        count: findings.length,
        fixable: findings.filter((finding) => finding.kind === 'term').length,
        findings,
      },
      null,
      2,
    ),
  )

  return strict && findings.length > 0 ? 1 : 0
}
