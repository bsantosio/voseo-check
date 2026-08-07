/**
 * Durante un merge sin resolver la revisión no puede afirmar nada: git deja
 * las entradas en conflicto fuera del diff.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url))

function cli(cwd, args = []) {
  try {
    return { stdout: execFileSync('node', [CLI, ...args], { cwd, encoding: 'utf8' }), code: 0 }
  } catch (error) {
    return { stdout: `${error.stdout ?? ''}${error.stderr ?? ''}`, code: error.status }
  }
}

/** Repo con un merge en conflicto sin resolver. */
function conflicted() {
  const dir = mkdtempSync(join(tmpdir(), 'voseo-conf-'))
  const git = (...args) => {
    try {
      execFileSync('git', args, { cwd: dir, stdio: 'ignore' })
    } catch {
      /* el merge falla a propósito */
    }
  }

  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@test.co')
  git('config', 'user.name', 'test')
  writeFileSync(join(dir, 'doc.md'), 'base\n', 'utf8')
  git('add', '-A')
  git('commit', '-qm', 'init')

  git('checkout', '-qb', 'rama')
  writeFileSync(join(dir, 'doc.md'), 'Tenés la versión de la rama\n', 'utf8')
  git('commit', '-qam', 'rama')

  git('checkout', '-q', 'main')
  writeFileSync(join(dir, 'doc.md'), 'Podés ver la versión de main\n', 'utf8')
  git('commit', '-qam', 'main')

  git('merge', 'rama')

  return dir
}

describe('merge sin resolver', () => {
  it('avisa en vez de reportar limpio', () => {
    const dir = conflicted()
    const { stdout } = cli(dir, ['--staged'])

    assert.match(stdout, /conflicto/i, `debe advertir: ${stdout}`)
  })

  it('con --strict no pasa como si estuviera revisado', () => {
    const dir = conflicted()

    assert.notEqual(cli(dir, ['--staged', '--strict']).code, 0)
  })

  it('lo informa también en JSON', () => {
    const dir = conflicted()
    const { stdout } = cli(dir, ['--staged', '--format', 'json'])

    assert.equal(JSON.parse(stdout).unmerged.length, 1)
  })

  it('--all no se ve afectado: lee del disco', () => {
    const dir = conflicted()

    assert.equal(cli(dir, ['--all', '--strict']).code, 1, 'los markers traen ambas versiones')
  })
})
