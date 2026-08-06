/**
 * Tests de `voseo.config.json`.
 *
 * Lo que importa acá es que un config roto FALLE con un mensaje claro en vez
 * de ignorarse en silencio: un linter que se desactiva solo por un JSON mal
 * escrito es peor que no tenerlo.
 */

import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { loadConfig } from '../src/config.mjs'
import { detectInText } from '../src/detect.mjs'

/**
 * @param {string | null} content
 * @returns {string} ruta del repo temporal
 */
function repoWith(content) {
  const dir = mkdtempSync(join(tmpdir(), 'voseo-config-'))
  if (content !== null) writeFileSync(join(dir, 'voseo.config.json'), content, 'utf8')
  return dir
}

describe('voseo.config.json', () => {
  it('sin archivo devuelve configuración vacía', () => {
    const config = loadConfig(repoWith(null))

    assert.equal(config.extraTerms.size, 0)
    assert.equal(config.allow.size, 0)
    assert.equal(config.strict, null)
  })

  it('carga términos propios y los detecta', () => {
    const config = loadConfig(repoWith('{"terms":{"cachái":"entiendes"}}'))
    const hits = detectInText('¿Cachái lo que digo?', { extraTerms: config.extraTerms })

    assert.equal(hits.length, 1)
    assert.equal(hits[0].fix, 'entiendes')
  })

  it('los términos propios no distinguen mayúsculas', () => {
    const config = loadConfig(repoWith('{"terms":{"weón":"amigo"}}'))

    assert.equal(detectInText('Weón', { extraTerms: config.extraTerms }).length, 1)
    assert.equal(detectInText('WEÓN', { extraTerms: config.extraTerms }).length, 1)
  })

  it('trata los metacaracteres de un término propio como literales', () => {
    const config = loadConfig(repoWith('{"terms":{"a.b":"ab"}}'))

    assert.equal(detectInText('a.b', { extraTerms: config.extraTerms }).length, 1)
    assert.equal(detectInText('axb', { extraTerms: config.extraTerms }).length, 0)
  })

  it('normaliza allow a minúsculas', () => {
    const config = loadConfig(repoWith('{"allow":["Dale","CHE"]}'))

    assert.ok(config.allow.has('dale'))
    assert.ok(config.allow.has('che'))
  })

  it('lee strict solo si es booleano', () => {
    assert.equal(loadConfig(repoWith('{"strict":true}')).strict, true)
    assert.equal(loadConfig(repoWith('{"strict":"yes"}')).strict, null)
  })

  it('falla con mensaje claro si el JSON está roto', () => {
    assert.throws(() => loadConfig(repoWith('{ nope')), /no es JSON válido/)
  })

  it('falla si un término no trae corrección utilizable', () => {
    assert.throws(() => loadConfig(repoWith('{"terms":{"x":123}}')), /necesita una corrección/)
  })
})

describe('escape hatch', () => {
  it('una línea con voseo-ok no reporta nada', () => {
    assert.equal(detectInText('tenés que hacerlo // voseo-ok').length, 0)
  })

  it('sin el comentario sí reporta', () => {
    assert.ok(detectInText('tenés que hacerlo').length > 0)
  })
})
