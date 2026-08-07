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
 * @param {{ strict: boolean, github: boolean, quiet: boolean, mode: string, unmerged?: string[] }} options
 * @returns {number} exit code
 */
export function report(findings, { strict, github, quiet, mode, unmerged = [] }) {
  const scope = mode === 'all' ? 'el repositorio' : 'las líneas añadidas'

  if (unmerged.length > 0) {
    console.log(
      `⚠️  ${unmerged.length} archivo(s) con conflicto de merge sin resolver quedaron sin revisar:`,
    )
    for (const file of unmerged) console.log(`     ${file}`)
    console.log('   Resuelve el merge y vuelve a correr la revisión.\n')
  }

  if (findings.length === 0) {
    if (!quiet && unmerged.length === 0) console.log(`✅ Sin voseo argentino en ${scope}.`)
    return strict && unmerged.length > 0 ? 1 : 0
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
 * @param {{ strict: boolean, selection: { mode: string, base?: string, paths?: string[] }, unmerged?: string[] }} options
 * @returns {number} exit code
 */
export function reportJson(findings, { strict, selection, unmerged = [] }) {
  console.log(
    JSON.stringify(
      {
        mode: selection.mode,
        base: selection.base ?? null,
        paths: selection.paths ?? [],
        count: findings.length,
        unmerged,
        findings,
      },
      null,
      2,
    ),
  )

  return strict && (findings.length > 0 || unmerged.length > 0) ? 1 : 0
}
