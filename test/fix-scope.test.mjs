/**
 * `--fix` solo corrige con `--all`.
 *
 * En los modos de diff las coordenadas describen el índice o HEAD, no el
 * archivo en disco. Dereferenciar unas contra el otro fue el origen de toda
 * la clase de corrupción, así que la combinación no existe.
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
  const dir = mkdtempSync(join(tmpdir(), 'voseo-scope-'))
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

describe('--fix exige --all', () => {
  const rejected = [
    ['sin modo', ['--fix']],
    ['con --staged', ['--staged', '--fix']],
    ['con --base', ['--base', 'main', '--fix']],
  ]

  for (const [label, args] of rejected) {
    it(`rechaza ${label}`, () => {
      const dir = repo({ 'doc.md': 'Tenés que verlo.\n' })
      const before = readFileSync(join(dir, 'doc.md'), 'utf8')

      const { code, stdout } = cli(dir, args)

      assert.equal(code, 2, `debe ser error de uso: ${stdout}`)
      assert.match(stdout, /--all/, 'debe decir qué hacer')
      assert.equal(readFileSync(join(dir, 'doc.md'), 'utf8'), before, 'no escribe nada')
    })
  }

  it('acepta --all --fix', () => {
    const dir = repo({ 'doc.md': 'Tenés que verlo.\n' })

    cli(dir, ['--all', '--fix'])

    assert.match(readFileSync(join(dir, 'doc.md'), 'utf8'), /Tienes/)
  })

  it('acepta --all --fix acotado a una ruta', () => {
    const dir = repo({ 'docs/a.md': 'Tenés uno.\n', 'otro.md': 'Tenés dos.\n' })

    cli(dir, ['--all', '--fix', 'docs'])

    assert.match(readFileSync(join(dir, 'docs/a.md'), 'utf8'), /Tienes/)
    assert.match(readFileSync(join(dir, 'otro.md'), 'utf8'), /Tenés/, 'fuera de la ruta no se toca')
  })

  it('no escribe si la autodetección elige all por su cuenta', () => {
    // Sin índice ni rama base el modo sería `all`, pero la escritura no puede
    // depender del entorno.
    const dir = repo({ 'doc.md': 'Tenés que verlo.\n' })
    const before = readFileSync(join(dir, 'doc.md'), 'utf8')

    const { code } = cli(dir, ['--fix'])

    assert.equal(code, 2)
    assert.equal(readFileSync(join(dir, 'doc.md'), 'utf8'), before)
  })
})

describe('--all --fix sigue siendo honesto', () => {
  it('un archivo que no puede reescribir no ablanda --strict', () => {
    const dir = repo({ 'bloqueado.md': 'Tenés que verlo.\n' })
    execFileSync('chmod', ['444', join(dir, 'bloqueado.md')])

    const { code, stdout } = cli(dir, ['--all', '--fix', '--strict'])

    assert.notEqual(code, 0, `un hallazgo sin corregir debe fallar: ${stdout}`)
  })

  it('deja intacto un archivo que no es UTF-8', () => {
    const dir = repo({ 'base.md': 'x\n' })
    const latin1 = Buffer.from('Tenés que ver el año.\n', 'latin1')
    writeFileSync(join(dir, 'legacy.md'), latin1)
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    cli(dir, ['--all', '--fix'])

    assert.ok(readFileSync(join(dir, 'legacy.md')).equals(latin1), 'byte por byte igual')
  })
})

describe('rutas desde un subdirectorio', () => {
  it('resuelve el argumento contra el cwd, no contra la raíz', () => {
    const dir = repo({ 'sub/docs/a.md': 'Tenés en sub.\n', 'otro/b.md': 'Tenés en otro.\n' })

    const { stdout } = cli(join(dir, 'sub'), ['--all', 'docs', '--format', 'json'])
    const { findings } = JSON.parse(stdout)

    assert.equal(findings.length, 1)
    assert.equal(findings[0].file, 'sub/docs/a.md', 'la ruta reportada es relativa a la raíz')
  })

  it('«.» desde un subdirectorio abarca solo ese subdirectorio', () => {
    const dir = repo({ 'sub/a.md': 'Tenés en sub.\n', 'otro/b.md': 'Tenés en otro.\n' })

    const { stdout } = cli(join(dir, 'sub'), ['--all', '.', '--format', 'json'])

    assert.equal(JSON.parse(stdout).count, 1)
  })

  it('sin argumentos revisa el proyecto entero desde donde sea', () => {
    const dir = repo({ 'sub/a.md': 'Tenés en sub.\n', 'otro/b.md': 'Tenés en otro.\n' })

    const { stdout } = cli(join(dir, 'sub'), ['--all', '--format', 'json'])

    assert.equal(JSON.parse(stdout).count, 2)
  })
})
