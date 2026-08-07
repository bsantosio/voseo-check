/**
 * voseo-check detecta; no reescribe.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url))

function repo(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'voseo-nofix-'))
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' })
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@test.co')
  git('config', 'user.name', 'test')
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
  git('add', '-A')
  git('commit', '-qm', 'init')
  return dir
}

function cli(cwd, args = []) {
  try {
    return { stdout: execFileSync('node', [CLI, ...args], { cwd, encoding: 'utf8' }), code: 0 }
  } catch (error) {
    return { stdout: `${error.stdout ?? ''}${error.stderr ?? ''}`, code: error.status }
  }
}

describe('la herramienta no escribe archivos', () => {
  for (const args of [['--fix'], ['--all', '--fix'], ['--staged', '--fix']]) {
    it(`rechaza ${args.join(' ')}`, () => {
      const dir = repo({ 'doc.md': 'Tenés que verlo.\n' })
      const before = readFileSync(join(dir, 'doc.md'), 'utf8')

      const { code, stdout } = cli(dir, args)

      assert.equal(code, 2, `debe ser opción desconocida: ${stdout}`)
      assert.equal(readFileSync(join(dir, 'doc.md'), 'utf8'), before)
    })
  }

  it('una auditoría completa deja todo intacto', () => {
    const dir = repo({ 'a.md': 'Tenés uno.\n', 'b.md': 'Che, el laburo.\n' })
    const before = ['a.md', 'b.md'].map((f) => readFileSync(join(dir, f), 'utf8'))

    cli(dir, ['--all'])

    for (const [index, file] of ['a.md', 'b.md'].entries()) {
      assert.equal(readFileSync(join(dir, file), 'utf8'), before[index])
    }
  })

  it('la ayuda no promete correcciones', () => {
    const dir = repo({ 'x.md': 'x\n' })
    const { stdout } = cli(dir, ['--help'])

    assert.doesNotMatch(stdout, /--fix/)
  })

  it('el reporte no ofrece corregir', () => {
    const dir = repo({ 'doc.md': 'Tenés que verlo.\n' })
    const { stdout } = cli(dir, ['--all'])

    assert.doesNotMatch(stdout, /--fix/)
  })
})
