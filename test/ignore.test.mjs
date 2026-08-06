/**
 * Tests del lector de .voseoignore. Corre con `node --test scripts/`.
 */

import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { loadIgnore } from '../src/ignore.mjs'

/**
 * Escribe un .voseoignore temporal y devuelve su predicado.
 * @param {string} content
 */
function ignoreFrom(content) {
  const dir = mkdtempSync(join(tmpdir(), 'voseoignore-'))
  const path = join(dir, '.voseoignore')
  writeFileSync(path, content)
  return loadIgnore(path)
}

describe('.voseoignore', () => {
  it('sin archivo no ignora nada', () => {
    const ignored = loadIgnore('/ruta/que/no/existe/.voseoignore')
    assert.equal(ignored('docs/ci.md'), false)
  })

  it('ignora comentarios y líneas vacías', () => {
    const ignored = ignoreFrom('# solo un comentario\n\n   \n')
    assert.equal(ignored('docs/ci.md'), false)
  })

  it('ignora un directorio completo', () => {
    const ignored = ignoreFrom('.agents/skills/\n')
    assert.equal(ignored('.agents/skills/sunix-pr/SKILL.md'), true)
    assert.equal(ignored('.agents/otros/SKILL.md'), false)
  })

  it('ignora por glob en cualquier nivel', () => {
    const ignored = ignoreFrom('*.generated.ts\n')
    assert.equal(ignored('services/api/src/types.generated.ts'), true)
    assert.equal(ignored('types.generated.ts'), true)
    assert.equal(ignored('services/api/src/types.ts'), false)
  })

  it('ancla el patrón cuando incluye una barra', () => {
    const ignored = ignoreFrom('docs/gitflow.md\n')
    assert.equal(ignored('docs/gitflow.md'), true)
    assert.equal(ignored('otro/docs/gitflow.md'), false)
  })

  it('soporta globstar', () => {
    const ignored = ignoreFrom('docs/**/*.md\n')
    assert.equal(ignored('docs/ci.md'), true)
    assert.equal(ignored('docs/features/plan.md'), true)
    assert.equal(ignored('services/docs/ci.md'), false)
  })

  it('re-incluye con negación, gana la última regla', () => {
    const ignored = ignoreFrom('docs/\n!docs/ci.md\n')
    assert.equal(ignored('docs/gitflow.md'), true)
    assert.equal(ignored('docs/ci.md'), false)
  })

  it('respeta el orden: una regla posterior vuelve a excluir', () => {
    const ignored = ignoreFrom('!docs/ci.md\ndocs/\n')
    assert.equal(ignored('docs/ci.md'), true)
  })

  it('no confunde un prefijo con el path completo', () => {
    const ignored = ignoreFrom('docs/\n')
    assert.equal(ignored('docsite/ci.md'), false)
  })

  it('trata los metacaracteres de regex como literales', () => {
    const ignored = ignoreFrom('scripts/a+b(c).md\n')
    assert.equal(ignored('scripts/a+b(c).md'), true)
    assert.equal(ignored('scripts/aaab(c).md'), false)
  })
})
