/**
 * Tests de `voseo-check init`.
 *
 * El modo interactivo se ejercita alimentando stdin; el no interactivo
 * (sin TTY, como en CI) debe resolverse solo con banderas y defaults.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url))

/** @returns {string} */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'voseo-init-'))
  execFileSync('git', ['init', '-q'], { cwd: dir })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x' }), 'utf8')
  return dir
}

/**
 * @param {string} cwd
 * @param {string[]} args
 * @param {string} [input]
 */
function init(cwd, args = [], input = '') {
  try {
    return {
      stdout: execFileSync('node', [CLI, 'init', ...args], { cwd, encoding: 'utf8', input }),
      code: 0,
    }
  } catch (error) {
    return { stdout: `${error.stdout ?? ''}${error.stderr ?? ''}`, code: error.status }
  }
}

/**
 * @param {string} dir
 * @returns {object}
 */
function config(dir) {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).voseo ?? {}
}

describe('init sin TTY (CI, scripts)', () => {
  it('no se queda esperando respuestas', () => {
    const dir = repo()
    const { code } = init(dir)

    assert.equal(code, 0)
  })

  it('aplica los defaults: pre-commit y CI, sin pre-push', () => {
    const dir = repo()
    init(dir)

    assert.ok(existsSync(join(dir, '.husky/pre-commit')), 'pre-commit')
    assert.ok(existsSync(join(dir, '.github/workflows/voseo.yml')), 'workflow')
    assert.ok(!existsSync(join(dir, '.husky/pre-push')), 'pre-push no va por defecto')
  })
})

describe('init con banderas', () => {
  it('--pre-push instala el hook de push', () => {
    const dir = repo()
    init(dir, ['--pre-push'])

    assert.ok(existsSync(join(dir, '.husky/pre-push')))
  })

  it('--no-pre-commit lo omite', () => {
    const dir = repo()
    init(dir, ['--no-pre-commit'])

    assert.ok(!existsSync(join(dir, '.husky/pre-commit')))
  })

  it('--no-ci omite el workflow', () => {
    const dir = repo()
    init(dir, ['--no-ci'])

    assert.ok(!existsSync(join(dir, '.github/workflows/voseo.yml')))
  })

  it('--scope all deja los hooks revisando todo el proyecto', () => {
    const dir = repo()
    init(dir, ['--scope', 'all'])

    assert.match(readFileSync(join(dir, '.husky/pre-commit'), 'utf8'), /--all/)
  })

  it('--strict va al workflow, pero el package.json se indica sin tocarlo', () => {
    const dir = repo()
    const before = readFileSync(join(dir, 'package.json'), 'utf8')
    const { stdout } = init(dir, ['--strict'])

    assert.match(readFileSync(join(dir, '.github/workflows/voseo.yml'), 'utf8'), /strict: "true"/)
    assert.equal(readFileSync(join(dir, 'package.json'), 'utf8'), before, 'no lo reescribe')
    assert.match(stdout, /"strict": true/, 'indica qué agregar')
  })

  it('sin --strict no menciona configuración pendiente', () => {
    const dir = repo()
    const { stdout } = init(dir, ['--no-pre-push'])

    assert.doesNotMatch(stdout, /"strict": true/)
    assert.equal(config(dir).strict, undefined)
  })
})

describe('init interactivo', () => {
  it('pregunta y respeta las respuestas', () => {
    const dir = repo()
    // pre-commit: sí · pre-push: sí · CI: no · alcance: todo · strict: sí
    const { stdout } = init(dir, ['--interactive'], 's\ns\nn\n2\ns\n')

    assert.match(stdout, /pre-commit/i, 'debe preguntar por el pre-commit')
    assert.ok(existsSync(join(dir, '.husky/pre-push')), 'instala pre-push')
    assert.ok(!existsSync(join(dir, '.github/workflows/voseo.yml')), 'omite CI')
    assert.match(readFileSync(join(dir, '.husky/pre-commit'), 'utf8'), /--all/)
    assert.match(stdout, /"strict": true/, 'indica la configuración a agregar')
  })

  it('una respuesta vacía toma el default', () => {
    const dir = repo()
    init(dir, ['--interactive'], '\n\n\n\n\n')

    assert.ok(existsSync(join(dir, '.husky/pre-commit')), 'default sí')
    assert.ok(!existsSync(join(dir, '.husky/pre-push')), 'default no')
    assert.ok(existsSync(join(dir, '.github/workflows/voseo.yml')), 'default sí')
  })
})

describe('el hook usa el gestor de paquetes del repo', () => {
  /**
   * @param {string} lockfile
   * @param {string[]} [args]
   * @returns {string} contenido del hook
   */
  function hookWith(lockfile, args = []) {
    const dir = repo()
    if (lockfile) writeFileSync(join(dir, lockfile), '', 'utf8')
    init(dir, args)
    return readFileSync(join(dir, '.husky/pre-commit'), 'utf8')
  }

  it('usa pnpm dlx con pnpm-lock.yaml', () => {
    assert.match(hookWith('pnpm-lock.yaml'), /pnpm dlx voseo-check/)
  })

  it('usa yarn dlx con yarn.lock', () => {
    assert.match(hookWith('yarn.lock'), /yarn dlx voseo-check/)
  })

  it('usa bunx con bun.lock', () => {
    assert.match(hookWith('bun.lock'), /bunx voseo-check/)
  })

  it('usa npx con package-lock.json', () => {
    assert.match(hookWith('package-lock.json'), /npx --yes voseo-check/)
  })

  it('sin lockfile cae a npx', () => {
    assert.match(hookWith(''), /npx --yes voseo-check/)
  })

  it('prefiere packageManager sobre el lockfile', () => {
    const dir = repo()
    writeFileSync(join(dir, 'package-lock.json'), '', 'utf8')
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'x', packageManager: 'pnpm@9.0.0' }),
      'utf8',
    )
    init(dir)

    assert.match(readFileSync(join(dir, '.husky/pre-commit'), 'utf8'), /pnpm dlx/)
  })

  it('el pre-push también lo respeta', () => {
    const hook = hookWith('pnpm-lock.yaml', ['--pre-push'])
    assert.match(hook, /pnpm dlx/)
  })
})
