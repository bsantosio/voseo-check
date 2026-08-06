/**
 * Tests de `--fix`.
 *
 * La regla que sostiene este módulo: corregir de más es peor que no corregir.
 * Un reemplazo mecánico sobre un enclítico produce español mal escrito
 * («hácelo» en vez de «hazlo»), así que esos hallazgos deben quedar intactos.
 */

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { fixContent, matchCase } from '../src/fix.mjs'

describe('matchCase', () => {
  it('conserva minúscula', () => {
    assert.equal(matchCase('tenés', 'tienes'), 'tienes')
  })

  it('conserva capitalización inicial', () => {
    assert.equal(matchCase('Tenés', 'tienes'), 'Tienes')
  })

  it('conserva mayúsculas completas', () => {
    assert.equal(matchCase('TENÉS', 'tienes'), 'TIENES')
  })
})

describe('fixContent', () => {
  it('reemplaza un término simple', () => {
    const { content, applied } = fixContent('Si tenés dudas, avisa.')

    assert.equal(content, 'Si tienes dudas, avisa.')
    assert.equal(applied, 1)
  })

  it('respeta la capitalización del original', () => {
    assert.equal(fixContent('Tenés razón.').content, 'Tienes razón.')
  })

  it('corrige varias ocurrencias de la misma línea', () => {
    const { content } = fixContent('tenés y tenés otra vez')

    assert.equal(content, 'tienes y tienes otra vez')
  })

  it('NO toca los enclíticos y los cuenta como omitidos', () => {
    const { content, applied, skipped } = fixContent('Por favor hacelo ahora.')

    assert.equal(content, 'Por favor hacelo ahora.')
    assert.equal(applied, 0)
    assert.equal(skipped, 1)
  })

  it('corrige el término y deja el enclítico en la misma línea', () => {
    const { content, applied, skipped } = fixContent('Si tenés dudas, hacelo igual.')

    assert.equal(content, 'Si tienes dudas, hacelo igual.')
    assert.equal(applied, 1)
    assert.equal(skipped, 1)
  })

  it('no toca una línea marcada con voseo-ok', () => {
    const line = 'Ejemplo de voseo: tenés. <!-- voseo-ok -->'

    assert.equal(fixContent(line).content, line)
  })

  it('respeta allow', () => {
    const line = 'Che, mira esto.'
    const { content } = fixContent(line, { allow: new Set(['che']) })

    assert.equal(content, line)
  })

  it('aplica términos propios de la configuración', () => {
    const { content } = fixContent('¿Cachái?', {
      extraTerms: new Map([['cachái', 'entiendes']]),
    })

    assert.equal(content, '¿Entiendes?')
  })

  it('no corta palabras que contienen la forma', () => {
    // "mantenés" no debe convertirse en "man" + "tienes".
    assert.equal(fixContent('Vos mantenés el control.').content, 'Vos mantienes el control.')
  })

  it('preserva el resto del archivo intacto', () => {
    const original = 'línea uno\ntenés algo\nlínea tres\n'

    assert.equal(fixContent(original).content, 'línea uno\ntienes algo\nlínea tres\n')
  })
})
