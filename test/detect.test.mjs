/**
 * Tests del detector de voseo. Corre con `npm test`.
 *
 * El caso que importa es el NEGATIVO: un linter con falsos positivos se
 * desactiva a la semana. Cada vez que se agregue un término a `src/terms.mjs`,
 * agregar aquí la palabra del español neutro con la que podría colisionar.
 */

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { detectInText } from '../src/detect.mjs'
import { FIX_BY_TERM } from '../src/terms.mjs'

/**
 * Wrapper sobre el detector real. El test NO replica la lógica a propósito:
 * una réplica se desincroniza y deja pasar regresiones.
 * @param {string} text
 * @returns {string[]} términos detectados, en minúscula
 */
function detect(text) {
  return detectInText(text).map((hit) => hit.term.toLowerCase())
}

describe('presente de indicativo voseante', () => {
  const cases = ['sos', 'tenés', 'podés', 'querés', 'sabés', 'hacés', 'decís', 'venís', 'pensás']

  for (const term of cases) {
    it(`detecta «${term}»`, () => {
      assert.deepEqual(detect(`Vos ${term} algo.`), [term])
    })
  }

  it('prefiere la forma más larga sobre su sufijo', () => {
    // "mantenés" contiene "tenés": la alternancia debe elegir la palabra entera.
    assert.deepEqual(detect('Vos mantenés el control.'), ['mantenés'])
  })
})

describe('imperativo voseante', () => {
  const cases = ['mirá', 'cambiá', 'hacé', 'poné', 'vení', 'decí', 'fijate', 'acordate']

  for (const term of cases) {
    it(`detecta «${term}»`, () => {
      assert.deepEqual(detect(`${term} eso.`), [term])
    })
  }
})

describe('reflexivos voseantes (clítico "te", listados uno por uno)', () => {
  const cases = ['quedate', 'andate', 'ponete', 'hacete', 'sentate', 'apurate', 'fijate']

  for (const term of cases) {
    it(`detecta «${term}»`, () => {
      assert.deepEqual(detect(`Por favor ${term} ahora.`), [term])
    })
  }
})

describe('imperativo voseante con enclítico', () => {
  const cases = ['agregalo', 'contame', 'decile', 'hacelo', 'avisanos', 'mandales', 'mostrale']

  for (const term of cases) {
    it(`detecta «${term}»`, () => {
      assert.deepEqual(detect(`Por favor ${term} ahora.`), [term])
    })
  }
})

describe('léxico rioplatense', () => {
  it('detecta muletillas y jerga', () => {
    assert.deepEqual(detect('Che, el laburo del pibe fue un quilombo.'), [
      'che',
      'laburo',
      'pibe',
      'quilombo',
    ])
  })
})

describe('falsos positivos — español neutro que NO debe reportarse', () => {
  const clean = {
    'futuro de tuteo': 'Harás bien; podrás verlo y verás que tendrás razón, serás e irás.',
    'agudas comunes en -ás/-és/-ís':
      'Además, jamás, quizás, atrás, detrás, demás, compás, través, revés, cortés, interés, inglés, francés, después, país.',
    'pretérito de 1ª persona (homógrafo del imperativo -ir)':
      'Yo abrí el archivo, seguí el proceso, escribí el test, viví, salí, subí, elegí y decidí.',
    'pretérito de 1ª persona de verbos -ar': 'Yo creé el registro, pasé el filtro y dejé la sesión.',
    'imperativo de tuteo dar + le': 'Dale el archivo a Juan cuando esté listo.',
    'imperfecto de subjuntivo (colisión del clítico "se")':
      'Si él pasase el filtro, lo dejase pasar, lo mandase y lo buscase de nuevo.',
    'sustantivos que terminan como raíz + clítico':
      'El tomate del almuerzo, los ajustes generales, un regalo, el intervalo y el modelo.',
    'presente de tuteo sin clítico': 'Él crea la sesión, marca el registro, copia y activa el flag.',
    'primera persona en -o': 'Yo señalo el error, controlo el flujo y calculo el título.',
    // El sufijo inglés -ate colisionaba con raíz + clítico "te" y llenaba de
    // ruido cualquier repo de código. Por eso "te" no se compone automáticamente.
    'identificadores en inglés terminados en -ate':
      'CREATE SCHEMA; create_parent(); validate_env(); activate flag; generate token; eliminate row; update template.',
    'palabras en inglés terminadas en -ale/-ame/-alo':
      'locale, scale, sale, finale, name, frame, username, rename, filename, halo.',
    'tuteo correcto': 'Tú tienes que revisar esto; el sistema está listo y anda bien.',
  }

  for (const [label, text] of Object.entries(clean)) {
    it(`ignora ${label}`, () => {
      assert.deepEqual(detect(text), [])
    })
  }

  it('ignora SOS en mayúscula (acrónimo)', () => {
    assert.deepEqual(detect('Emitimos una señal SOS desde el gateway.'), [])
  })

  it('sí detecta "sos" en minúscula', () => {
    assert.deepEqual(detect('Vos sos el owner.'), ['sos'])
  })
})

describe('integridad del diccionario', () => {
  it('toda forma listada tiene sugerencia', () => {
    for (const [term, fix] of FIX_BY_TERM) {
      assert.ok(fix && fix.length > 0, `«${term}» no tiene corrección sugerida`)
    }
  })

  it('ninguna forma listada se detecta a sí misma dos veces', () => {
    for (const term of FIX_BY_TERM.keys()) {
      assert.ok(detect(` ${term} `).length <= 1, `«${term}» genera hallazgos duplicados`)
    }
  })
})

describe('imperativo -ir con enclítico', () => {
  // La raíz suelta es homógrafa del pretérito y está excluida a propósito,
  // pero con el clítico pegado la ambigüedad desaparece.
  const voseo = [
    'escribime',
    'abrime',
    'decime',
    'seguime',
    'pedile',
    'conseguilo',
    'definila',
    'decinos',
    'subilo',
  ]

  for (const term of voseo) {
    it(`detecta «${term}»`, () => {
      assert.deepEqual(detect(term), [term])
    })
  }

  // El plural en -imos termina en "mos", que no es un clítico. Si alguien
  // agrega "mos" a CLITICOS, estos tests son los que se rompen.
  const neutro = [
    'decimos',
    'salimos',
    'vivimos',
    'subimos',
    'pedimos',
    'elegimos',
    'sentimos',
    'repetimos',
    'definimos',
    'recibimos',
    'permitimos',
    'conseguimos',
    'abrimos',
  ]

  for (const term of neutro) {
    it(`no marca «${term}» (1ª persona del plural)`, () => {
      assert.deepEqual(detect(term), [])
    })
  }

  it('no marca «salinos» ni «abriles»', () => {
    assert.deepEqual(detect('depósitos salinos'), [])
    assert.deepEqual(detect('los abriles'), [])
  })

  it('sigue sin marcar el pretérito suelto', () => {
    assert.deepEqual(detect('yo abrí el archivo'), [])
    assert.deepEqual(detect('yo escribí ayer'), [])
  })
})
