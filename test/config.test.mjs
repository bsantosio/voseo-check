/**
 * Tests de la configuración.
 *
 * Lo que importa aquí es que un config roto FALLE con un mensaje claro en vez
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
 * @param {{ pkg?: object, config?: object | string }} files
 * @returns {string} ruta del repo temporal
 */
function repoWith({ pkg, config } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'voseo-config-'))

  if (pkg !== undefined) {
    writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg), 'utf8')
  }

  if (config !== undefined) {
    const body = typeof config === 'string' ? config : JSON.stringify(config)
    writeFileSync(join(dir, 'voseo.config.json'), body, 'utf8')
  }

  return dir
}

describe('de dónde sale la configuración', () => {
  it('sin nada devuelve configuración vacía', () => {
    const config = loadConfig(repoWith())

    assert.equal(config.extraTerms.size, 0)
    assert.equal(config.allow.size, 0)
    assert.deepEqual(config.ignore, [])
    assert.equal(config.strict, null)
    assert.equal(config.source, null)
  })

  it('lee la clave "voseo" de package.json', () => {
    const config = loadConfig(repoWith({ pkg: { name: 'x', voseo: { strict: true } } }))

    assert.equal(config.strict, true)
    assert.match(config.source, /package\.json/)
  })

  it('cae a voseo.config.json cuando package.json no trae la clave', () => {
    const config = loadConfig(repoWith({ pkg: { name: 'x' }, config: { strict: true } }))

    assert.equal(config.strict, true)
    assert.equal(config.source, 'voseo.config.json')
  })

  it('funciona sin package.json (repos que no son de Node)', () => {
    const config = loadConfig(repoWith({ config: { ignore: ['docs/**'] } }))

    assert.deepEqual(config.ignore, ['docs/**'])
  })

  it('package.json gana sobre voseo.config.json', () => {
    const config = loadConfig(
      repoWith({ pkg: { voseo: { strict: true } }, config: { strict: false } }),
    )

    assert.equal(config.strict, true)
  })
})

describe('contenido de la configuración', () => {
  it('carga términos propios y los detecta', () => {
    const config = loadConfig(repoWith({ pkg: { voseo: { terms: { cachái: 'entiendes' } } } }))
    const hits = detectInText('¿Cachái lo que digo?', { extraTerms: config.extraTerms })

    assert.equal(hits.length, 1)
    assert.equal(hits[0].fix, 'entiendes')
  })

  it('los términos propios no distinguen mayúsculas', () => {
    const config = loadConfig(repoWith({ pkg: { voseo: { terms: { weón: 'amigo' } } } }))

    assert.equal(detectInText('Weón', { extraTerms: config.extraTerms }).length, 1)
    assert.equal(detectInText('WEÓN', { extraTerms: config.extraTerms }).length, 1)
  })

  it('trata los metacaracteres de un término propio como literales', () => {
    const config = loadConfig(repoWith({ pkg: { voseo: { terms: { 'a.b': 'ab' } } } }))

    assert.equal(detectInText('a.b', { extraTerms: config.extraTerms }).length, 1)
    assert.equal(detectInText('axb', { extraTerms: config.extraTerms }).length, 0)
  })

  it('normaliza allow a minúsculas', () => {
    const config = loadConfig(repoWith({ pkg: { voseo: { allow: ['Dale', 'CHE'] } } }))

    assert.ok(config.allow.has('dale'))
    assert.ok(config.allow.has('che'))
  })

  it('lee strict solo si es booleano', () => {
    assert.equal(loadConfig(repoWith({ pkg: { voseo: { strict: true } } })).strict, true)
    assert.equal(loadConfig(repoWith({ pkg: { voseo: { strict: 'yes' } } })).strict, null)
  })
})

describe('configuración inválida', () => {
  it('falla con mensaje claro si el JSON está roto', () => {
    assert.throws(() => loadConfig(repoWith({ config: '{ nope' })), /no es JSON válido/)
  })

  it('falla si un término no trae corrección utilizable', () => {
    assert.throws(
      () => loadConfig(repoWith({ pkg: { voseo: { terms: { x: 123 } } } })),
      /necesita una corrección/,
    )
  })

  it('falla si ignore no es un array', () => {
    assert.throws(
      () => loadConfig(repoWith({ pkg: { voseo: { ignore: 'docs/**' } } })),
      /"ignore" debe ser un array/,
    )
  })

  it('falla si allow no es un array', () => {
    assert.throws(
      () => loadConfig(repoWith({ pkg: { voseo: { allow: 'dale' } } })),
      /"allow" debe ser un array/,
    )
  })

  it('falla si la configuración no es un objeto', () => {
    assert.throws(
      () => loadConfig(repoWith({ pkg: { voseo: ['nope'] } })),
      /debe ser un objeto/,
    )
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
