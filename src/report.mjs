/**
 * Salida para humanos y para GitHub Actions.
 *
 * El default es AVISAR, no fallar. Un linter de estilo que rompe el build el
 * primer día se desactiva el segundo; uno que avisa se lee y el problema se
 * drena solo. `--strict` existe para cuando el equipo ya está listo.
 */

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
    console.log(`  ${file}:${line}  «${term}» → ${fix}`)
    console.log(`    ${snippet.slice(0, 120)}`)

    if (github) {
      console.log(
        `::${severity} file=${file},line=${line},title=Voseo argentino::«${term}» → usa «${fix}» (tuteo neutro)`,
      )
    }
  }

  const fixable = findings.filter((finding) => finding.kind === 'term').length

  if (fixable > 0) {
    console.log(`\n  ${fixable} de ${findings.length} se corrigen con --fix.`)
  }

  console.log(
    '\n  Variedad objetivo: español neutro, tuteo.' +
      '\n  Falso positivo? Agrégalo a "allow" en la configuración,' +
      '\n  o escribe voseo-ok al final de la línea para saltarla.\n',
  )

  return strict ? 1 : 0
}

/**
 * Salida legible por máquina, para consumir desde otra herramienta.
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
