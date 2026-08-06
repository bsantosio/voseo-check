/**
 * Formas voseantes rioplatenses, con su equivalente en tuteo neutro.
 *
 * CRITERIO DE INCLUSIÓN: solo formas INEQUÍVOCAS. Una forma entra a la lista
 * únicamente si no colisiona con ninguna palabra válida del español neutro.
 *
 * Por eso NO se usa un patrón genérico tipo /\w+ás\b/: el futuro de tuteo
 * (harás, podrás, verás, tendrás) y palabras comunes (además, después, inglés,
 * país, jamás, quizás, interés) matchean ese patrón y generarían ruido
 * constante.
 *
 * EXCLUSIONES DELIBERADAS — no agregar sin releer esto:
 *
 *   1. Imperativos voseantes de verbos -ir: son homógrafos exactos de la 1ª
 *      persona del pretérito perfecto simple, que es español neutro correcto.
 *      "yo abrí el archivo" / "yo seguí el proceso" son válidos.
 *      → abrí, seguí, escribí, viví, salí, subí, elegí, conseguí, recibí,
 *        permití, decidí, partí.
 *
 *   2. Imperativos de verbos -ar en -é: colisionan con la 1ª persona del
 *      pretérito. "yo creé el registro" es válido. → creé, pasé, dejé.
 *
 *   3. "dale": imperativo de tuteo válido de dar + le. "dale el archivo a Juan".
 *
 *   4. Léxico ambiguo o compartido con el español de Chile: acá, onda, mina,
 *      capo, joya, plata, auto, celular.
 *
 * @typedef {{ term: string, fix: string, caseSensitive?: boolean }} VoseoTerm
 */

/**
 * Presente de indicativo voseante. El tuteo usa otra terminación en todos
 * estos casos, así que no hay colisión posible.
 * @type {VoseoTerm[]}
 */
const PRESENTE = [
  // "sos" es case-sensitive: SOS es un acrónimo legítimo.
  { term: 'sos', fix: 'eres', caseSensitive: true },
  { term: 'tenés', fix: 'tienes' },
  { term: 'mantenés', fix: 'mantienes' },
  { term: 'obtenés', fix: 'obtienes' },
  { term: 'contenés', fix: 'contienes' },
  { term: 'retenés', fix: 'retienes' },
  { term: 'podés', fix: 'puedes' },
  { term: 'querés', fix: 'quieres' },
  { term: 'sabés', fix: 'sabes' },
  { term: 'hacés', fix: 'haces' },
  { term: 'decís', fix: 'dices' },
  { term: 'venís', fix: 'vienes' },
  { term: 'prevenís', fix: 'previenes' },
  { term: 'vivís', fix: 'vives' },
  { term: 'seguís', fix: 'sigues' },
  { term: 'conseguís', fix: 'consigues' },
  { term: 'elegís', fix: 'eliges' },
  { term: 'escribís', fix: 'escribes' },
  { term: 'salís', fix: 'sales' },
  { term: 'ponés', fix: 'pones' },
  { term: 'componés', fix: 'compones' },
  { term: 'suponés', fix: 'supones' },
  { term: 'debés', fix: 'debes' },
  { term: 'creés', fix: 'crees' },
  { term: 'leés', fix: 'lees' },
  { term: 'conocés', fix: 'conoces' },
  { term: 'entendés', fix: 'entiendes' },
  { term: 'aprendés', fix: 'aprendes' },
  { term: 'respondés', fix: 'respondes' },
  { term: 'corrés', fix: 'corres' },
  { term: 'volvés', fix: 'vuelves' },
  { term: 'movés', fix: 'mueves' },
  { term: 'comés', fix: 'comes' },
  { term: 'pensás', fix: 'piensas' },
  { term: 'hablás', fix: 'hablas' },
  { term: 'trabajás', fix: 'trabajas' },
  { term: 'necesitás', fix: 'necesitas' },
  { term: 'usás', fix: 'usas' },
  { term: 'mirás', fix: 'miras' },
  { term: 'esperás', fix: 'esperas' },
  { term: 'buscás', fix: 'buscas' },
  { term: 'contás', fix: 'cuentas' },
  { term: 'mandás', fix: 'mandas' },
  { term: 'dejás', fix: 'dejas' },
  { term: 'tomás', fix: 'tomas' },
  { term: 'llamás', fix: 'llamas' },
  { term: 'cambiás', fix: 'cambias' },
  { term: 'agregás', fix: 'agregas' },
  { term: 'probás', fix: 'pruebas' },
  { term: 'revisás', fix: 'revisas' },
  { term: 'andás', fix: 'andas' },
  { term: 'empezás', fix: 'empiezas' },
  { term: 'cerrás', fix: 'cierras' },
  { term: 'guardás', fix: 'guardas' },
  { term: 'borrás', fix: 'borras' },
  { term: 'instalás', fix: 'instalas' },
  { term: 'configurás', fix: 'configuras' },
  { term: 'ejecutás', fix: 'ejecutas' },
  { term: 'validás', fix: 'validas' },
  { term: 'actualizás', fix: 'actualizas' },
  { term: 'llegás', fix: 'llegas' },
  { term: 'pasás', fix: 'pasas' },
  { term: 'quedás', fix: 'quedas' },
  { term: 'recordás', fix: 'recuerdas' },
  { term: 'preferís', fix: 'prefieres' },
  { term: 'sentís', fix: 'sientes' },
  { term: 'pedís', fix: 'pides' },
  { term: 'repetís', fix: 'repites' },
  { term: 'abrís', fix: 'abres' },
  { term: 'subís', fix: 'subes' },
  { term: 'definís', fix: 'defines' },
  { term: 'permitís', fix: 'permites' },
  { term: 'decidís', fix: 'decides' },
  // Familia -ertir/-vertir: el tuteo diptonga (e → ie), así que no hay
  // colisión posible con ninguna forma neutra.
  { term: 'revertís', fix: 'reviertes' },
  { term: 'convertís', fix: 'conviertes' },
  { term: 'invertís', fix: 'inviertes' },
  { term: 'advertís', fix: 'adviertes' },
  { term: 'divertís', fix: 'diviertes' },
]

/**
 * Imperativos voseantes. Solo verbos -ar (terminación -á) y -er (terminación
 * -é), donde el pretérito de 1ª persona usa otra vocal y no hay homografía.
 * @type {VoseoTerm[]}
 */
const IMPERATIVO = [
  { term: 'mirá', fix: 'mira' },
  { term: 'andá', fix: 'anda' },
  { term: 'dejá', fix: 'deja' },
  { term: 'probá', fix: 'prueba' },
  { term: 'revisá', fix: 'revisa' },
  { term: 'agregá', fix: 'agrega' },
  { term: 'cambiá', fix: 'cambia' },
  { term: 'usá', fix: 'usa' },
  { term: 'sacá', fix: 'saca' },
  { term: 'mandá', fix: 'manda' },
  { term: 'contá', fix: 'cuenta' },
  { term: 'buscá', fix: 'busca' },
  { term: 'esperá', fix: 'espera' },
  { term: 'tomá', fix: 'toma' },
  { term: 'llamá', fix: 'llama' },
  { term: 'pasá', fix: 'pasa' },
  { term: 'cerrá', fix: 'cierra' },
  { term: 'empezá', fix: 'empieza' },
  { term: 'guardá', fix: 'guarda' },
  { term: 'borrá', fix: 'borra' },
  { term: 'instalá', fix: 'instala' },
  { term: 'configurá', fix: 'configura' },
  { term: 'ejecutá', fix: 'ejecuta' },
  { term: 'validá', fix: 'valida' },
  { term: 'actualizá', fix: 'actualiza' },
  { term: 'chequeá', fix: 'revisa' },
  { term: 'quedá', fix: 'queda' },
  { term: 'avisá', fix: 'avisa' },
  { term: 'mostrá', fix: 'muestra' },
  { term: 'preguntá', fix: 'pregunta' },
  { term: 'intentá', fix: 'intenta' },
  { term: 'aplicá', fix: 'aplica' },
  { term: 'generá', fix: 'genera' },
  { term: 'evitá', fix: 'evita' },
  { term: 'consultá', fix: 'consulta' },
  { term: 'comprobá', fix: 'comprueba' },
  { term: 'ajustá', fix: 'ajusta' },
  { term: 'arreglá', fix: 'arregla' },
  { term: 'reemplazá', fix: 'reemplaza' },
  { term: 'eliminá', fix: 'elimina' },
  { term: 'creá', fix: 'crea' },
  { term: 'marcá', fix: 'marca' },
  { term: 'seleccioná', fix: 'selecciona' },
  { term: 'activá', fix: 'activa' },
  { term: 'copiá', fix: 'copia' },
  { term: 'descargá', fix: 'descarga' },
  { term: 'levantá', fix: 'levanta' },
  { term: 'reiniciá', fix: 'reinicia' },
  { term: 'desplegá', fix: 'despliega' },
  // Reflexivos voseantes, listados uno por uno porque el clítico "te" no se
  // compone automáticamente (ver CLITICOS). "tomate" queda fuera a propósito:
  // es la hortaliza.
  { term: 'fijate', fix: 'fíjate' },
  { term: 'acordate', fix: 'acuérdate' },
  { term: 'bancate', fix: 'aguanta' },
  { term: 'quedate', fix: 'quédate' },
  { term: 'andate', fix: 'ándate' },
  { term: 'venite', fix: 'vente' },
  { term: 'ponete', fix: 'ponte' },
  { term: 'hacete', fix: 'hazte' },
  { term: 'movete', fix: 'muévete' },
  { term: 'volvete', fix: 'vuélvete' },
  { term: 'dejate', fix: 'déjate' },
  { term: 'pasate', fix: 'pásate' },
  { term: 'sacate', fix: 'sácate' },
  { term: 'llamate', fix: 'llámate' },
  { term: 'mirate', fix: 'mírate' },
  { term: 'contate', fix: 'cuéntate' },
  { term: 'preparate', fix: 'prepárate' },
  { term: 'sentate', fix: 'siéntate' },
  { term: 'levantate', fix: 'levántate' },
  { term: 'apurate', fix: 'apúrate' },
  { term: 'tené', fix: 'ten' },
  { term: 'poné', fix: 'pon' },
  { term: 'hacé', fix: 'haz' },
  { term: 'corré', fix: 'corre' },
  { term: 'volvé', fix: 'vuelve' },
  { term: 'leé', fix: 'lee' },
  { term: 'meté', fix: 'mete' },
  { term: 'prendé', fix: 'prende' },
  { term: 'aprendé', fix: 'aprende' },
  { term: 'respondé', fix: 'responde' },
  { term: 'comé', fix: 'come' },
  { term: 'vení', fix: 'ven' },
  { term: 'decí', fix: 'di' },
  { term: 'mové', fix: 'mueve' },
]

/**
 * Léxico rioplatense sin ambigüedad con el español de Chile.
 * @type {VoseoTerm[]}
 */
const LEXICO = [
  { term: 'che', fix: 'quitar la muletilla' },
  { term: 'laburo', fix: 'trabajo' },
  { term: 'laburar', fix: 'trabajar' },
  { term: 'pibe', fix: 'chico' },
  { term: 'piba', fix: 'chica' },
  { term: 'boludo', fix: 'quitar' },
  { term: 'boluda', fix: 'quitar' },
  { term: 'quilombo', fix: 'desorden' },
  { term: 'copado', fix: 'genial' },
  { term: 'guita', fix: 'dinero' },
]

/**
 * Pronombres enclíticos que se pegan al imperativo voseante.
 *
 * Quedan fuera dos por colisión sistemática, no por ser raros:
 *
 *   "se" → para verbos -ar produce homógrafos exactos del imperfecto de
 *          subjuntivo, que es español neutro correcto ("si él pasase").
 *
 *   "te" → produce la terminación -ate, que es un sufijo verbal MUY común en
 *          inglés: create, validate, activate, generate, eliminate. En un repo
 *          de código eso genera cientos de falsos positivos. Los reflexivos
 *          voseantes reales se listan uno por uno en IMPERATIVO.
 *
 * @type {string[]}
 */
const CLITICOS = ['lo', 'la', 'los', 'las', 'le', 'les', 'me', 'nos']

/**
 * Formas con clítico que SÍ son palabras válidas del español neutro y por eso
 * nunca se reportan.
 * @type {Set<string>}
 */
const CLITICO_DENYLIST = new Set([
  'tomate', // hortaliza, no "tomá" + "te"
  'tomates',
  'generales', // plural de "general", no "generá" + "les"
  'generala',
  'salinos', // adjetivo de sal, no "salí" + "nos"
  'abriles', // plural de abril, no "abrí" + "les"
])

/**
 * Raíces de imperativos -ir, SOLO para la forma con enclítico.
 *
 * El imperativo suelto está excluido del diccionario por homografía con el
 * pretérito: "yo abrí el archivo" es correcto. Pero esa ambigüedad desaparece
 * al pegarle el clítico, porque nadie escribe "yo abrime": el neutro usa
 * "ábreme". Por eso estas raíces viven acá y no en IMPERATIVO — entran al
 * patrón de clíticos sin habilitar la forma suelta.
 *
 * El plural en -imos no colisiona: "decimos", "salimos" y "vivimos" terminan
 * en "mos", que no es ninguno de los CLITICOS.
 *
 * @type {Map<string, string>}
 */
const IMPERATIVO_IR_STEMS = new Map([
  ['abri', 'abre'],
  ['escribi', 'escribe'],
  ['segui', 'sigue'],
  ['deci', 'di'],
  ['vivi', 'vive'],
  ['subi', 'sube'],
  ['sali', 'sal'],
  ['elegi', 'elige'],
  ['pedi', 'pide'],
  ['senti', 'siente'],
  ['veni', 'ven'],
  ['permiti', 'permite'],
  ['consegui', 'consigue'],
  ['recibi', 'recibe'],
  ['decidi', 'decide'],
  ['repeti', 'repite'],
  ['defini', 'define'],
])

/**
 * Raíz del imperativo voseante sin su tilde final: al pegarle un clítico la
 * palabra deja de ser aguda y pierde el acento gráfico (mirá → miralo). Esa
 * forma sin tilde no existe en español neutro, que escribe "míralo".
 * @type {Map<string, string>}
 */
const IMPERATIVO_STEMS = new Map([
  ...IMPERATIVO
    // fijate/acordate ya llevan el clítico incorporado y se detectan como
    // término suelto; no son raíz de nada.
    .filter(({ term }) => /[áéí]$/.test(term))
    .map(({ term, fix }) => /** @type {[string, string]} */ ([
      term.replace(/á$/, 'a').replace(/é$/, 'e').replace(/í$/, 'i'),
      fix,
    ])),
  ...IMPERATIVO_IR_STEMS,
])

/** @type {VoseoTerm[]} */
export const VOSEO_TERMS = [...PRESENTE, ...IMPERATIVO, ...LEXICO]

/** Índice término → sugerencia, en minúscula. */
export const FIX_BY_TERM = new Map(
  VOSEO_TERMS.map(({ term, fix }) => [term.toLowerCase(), fix]),
)

/** Términos que solo cuentan como hallazgo en minúscula exacta. */
export const CASE_SENSITIVE_TERMS = new Set(
  VOSEO_TERMS.filter((entry) => entry.caseSensitive).map((entry) => entry.term),
)

/**
 * Una sola alternancia con límites que respetan letras acentuadas.
 * `\b` de JS trata las vocales acentuadas como no-palabra, así que "tenés"
 * dentro de "contenés" pasaría el borde derecho por error. Se usan lookarounds
 * sobre \p{L} para delimitar de verdad.
 */
export const VOSEO_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{M}])(${VOSEO_TERMS.map((entry) => entry.term)
    // Más largo primero: la alternancia es perezosa y "tenés" ganaría sobre
    // "mantenés" si el orden fuera alfabético.
    .sort((a, b) => b.length - a.length)
    .join('|')})(?![\\p{L}\\p{M}])`,
  'giu',
)

/**
 * Imperativo voseante + enclítico (agregalo, contame, decile, quedate).
 *
 * Se compone raíz × clítico en vez de enumerar las ~380 combinaciones: la
 * alternancia queda chica y agregar un imperativo a IMPERATIVO cubre de una
 * todas sus formas pronominales.
 */
export const VOSEO_CLITICO_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{M}])(${[...IMPERATIVO_STEMS.keys()]
    .sort((a, b) => b.length - a.length)
    .join('|')})(${CLITICOS.join('|')})(?![\\p{L}\\p{M}])`,
  'giu',
)

/**
 * Sugerencia para una forma con enclítico, o `null` si la palabra es español
 * neutro válido y no debe reportarse.
 *
 * No se calcula la tilde del tuteo (míralo, cuéntame) porque los irregulares
 * la rompen: "hacelo" es "hazlo", no "hácelo". El linter detecta; la tilde la
 * pone quien corrige.
 *
 * @param {string} stem raíz sin tilde, en minúscula
 * @param {string} clitico
 * @returns {string | null}
 */
export function resolveCliticoFix(stem, clitico) {
  if (CLITICO_DENYLIST.has(`${stem}${clitico}`)) return null

  const base = IMPERATIVO_STEMS.get(stem)
  return base ? `tuteo de «${base}» + «${clitico}»` : null
}
