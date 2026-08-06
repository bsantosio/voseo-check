/**
 * Regresiones encontradas en review. Cada test reproduce un defecto real.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { detectInText } from '../src/detect.mjs'
import { fixContent } from '../src/fix.mjs'
import { collectAddedLines } from '../src/sources.mjs'

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url))
const never = () => false

/**
 * Crea un repo git con los archivos dados ya commiteados.
 * @param {Record<string, string>} files
 * @returns {string} ruta del repo
 */
function repo(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'voseo-reg-'))
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' })

  git('init', '-q')
  git('config', 'user.email', 'test@test.co')
  git('config', 'user.name', 'test')
  git('config', 'commit.gpgsign', 'false')

  write(dir, files)
  git('add', '-A')
  git('commit', '-qm', 'init')

  return dir
}

/**
 * @param {string} dir
 * @param {Record<string, string>} files
 */
function write(dir, files) {
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
}

/**
 * @param {string} cwd
 * @param {string[]} args
 * @returns {{ stdout: string, code: number }}
 */
function cli(cwd, args = []) {
  try {
    return { stdout: execFileSync('node', [CLI, ...args], { cwd, encoding: 'utf8' }), code: 0 }
  } catch (error) {
    return { stdout: `${error.stdout ?? ''}${error.stderr ?? ''}`, code: error.status }
  }
}

describe('léxico rioplatense: se avisa, no se corrige', () => {
  it('no reescribe «che» con el texto de la sugerencia', () => {
    const { content, applied } = fixContent('Che, no seas boludo.')

    assert.equal(content, 'Che, no seas boludo.')
    assert.equal(applied, 0)
  })

  it('sigue reportándolos', () => {
    const hits = detectInText('Che, el laburo.')

    assert.equal(hits.length, 2)
  })

  it('los marca como no corregibles', () => {
    for (const hit of detectInText('Che, no seas boludo, qué quilombo, dame la guita.')) {
      assert.notEqual(hit.kind, 'term', `«${hit.term}» no debería ser auto-corregible`)
    }
  })

  it('el verbo voseante sí se corrige aunque comparta línea con léxico', () => {
    const { content } = fixContent('Che, tenés razón.')

    assert.equal(content, 'Che, tienes razón.')
  })
})

describe('--fix respeta el alcance del modo', () => {
  it('en modo diff no toca líneas preexistentes', () => {
    const dir = repo({ 'doc.md': 'Vos podés verlo.\n' })
    write(dir, { 'doc.md': 'Vos podés verlo.\nTenés que mirarlo.\n' })
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    cli(dir, ['--staged', '--fix'])

    assert.equal(readFileSync(join(dir, 'doc.md'), 'utf8'), 'Vos podés verlo.\nTienes que mirarlo.\n')
  })

  it('con --all corrige el archivo entero', () => {
    const dir = repo({ 'doc.md': 'Vos podés verlo.\nTenés que mirarlo.\n' })

    cli(dir, ['--all', '--fix'])

    assert.equal(readFileSync(join(dir, 'doc.md'), 'utf8'), 'Vos puedes verlo.\nTienes que mirarlo.\n')
  })
})

describe('--fix: códigos de salida y formato', () => {
  it('con --strict sale 1 si quedan hallazgos sin corregir', () => {
    const dir = repo({ 'doc.md': 'Hacelo y decile.\n' })

    assert.equal(cli(dir, ['--all', '--fix', '--strict']).code, 1)
  })

  it('con --strict sale 0 si no quedó nada pendiente', () => {
    const dir = repo({ 'doc.md': 'Tenés que verlo.\n' })

    assert.equal(cli(dir, ['--all', '--fix', '--strict']).code, 0)
  })

  it('con --format json emite JSON parseable', () => {
    const dir = repo({ 'doc.md': 'Tenés que verlo.\n' })
    const { stdout } = cli(dir, ['--all', '--fix', '--format', 'json'])

    assert.doesNotThrow(() => JSON.parse(stdout))
  })
})

describe('--fix no destruye la codificación', () => {
  it('deja intacto un archivo que no es UTF-8', () => {
    const dir = repo({ 'base.md': 'x\n' })
    const latin1 = Buffer.from('Tenés que ver el año.\n', 'latin1')
    writeFileSync(join(dir, 'legacy.md'), latin1)
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    cli(dir, ['--all', '--fix'])

    const after = readFileSync(join(dir, 'legacy.md'))
    assert.ok(!after.includes(Buffer.from([0xef, 0xbf, 0xbd])), 'no debe introducir U+FFFD')
  })
})

describe('parser de diff', () => {
  it('no confunde una línea de contenido «++ » con un encabezado', () => {
    const diff = [
      'diff --git a/x.md b/x.md',
      '--- a/x.md',
      '+++ b/x.md',
      '@@ -0,0 +1,2 @@',
      '+++ /dev/null',
      '+Tenés que verlo.',
    ].join('\n')

    const lines = collectAddedLines(diff, never)

    assert.equal(lines.length, 2)
    assert.ok(
      lines.every((line) => line.file === 'x.md'),
      `todas las líneas son de x.md, se obtuvo ${JSON.stringify(lines)}`,
    )
    assert.equal(lines[1].line, 2)
  })

  it('detecta el voseo que sigue a una línea «++ » (no queda en verde)', () => {
    const dir = repo({ 'guia.md': 'inicial\n' })
    write(dir, { 'guia.md': 'inicial\n++ /dev/null\nTenés que verlo.\n' })
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    const { code, stdout } = cli(dir, ['--staged', '--strict'])

    assert.equal(code, 1, `debería fallar; salida: ${stdout}`)
  })

  it('lee bien un path con acentos', () => {
    const dir = repo({ 'base.md': 'x\n' })
    write(dir, { 'documentación.md': 'Tenés que verlo.\n' })
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    const { stdout } = cli(dir, ['--staged', '--format', 'json'])
    const { findings } = JSON.parse(stdout)

    assert.equal(findings[0].file, 'documentación.md')
  })

  it('lee bien un path con espacios', () => {
    const dir = repo({ 'base.md': 'x\n' })
    write(dir, { 'mis notas.md': 'Tenés que verlo.\n' })
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    const { stdout } = cli(dir, ['--staged', '--format', 'json'])
    const { findings } = JSON.parse(stdout)

    assert.equal(findings[0].file, 'mis notas.md')
  })
})

describe('normalización unicode', () => {
  it('detecta voseo escrito en NFD', () => {
    assert.equal(detectInText('Podés hacerlo.'.normalize('NFD')).length, 1)
  })
})

describe('argumentos de ruta', () => {
  it('«.» abarca todo el proyecto', () => {
    const dir = repo({ 'docs/a.md': 'Tenés que verlo.\n' })

    assert.equal(cli(dir, ['--all', '--strict', '.']).code, 1)
  })

  it('una ruta inexistente es un error, no un pase', () => {
    const dir = repo({ 'docs/a.md': 'Tenés que verlo.\n' })

    assert.equal(cli(dir, ['--all', 'no-existe']).code, 2)
  })
})

describe('exclusiones: patrones patológicos', () => {
  it('no se cuelga con un glob de backtracking exponencial', () => {
    const dir = repo({
      'package.json': JSON.stringify({ voseo: { ignore: ['**a**a**a**a**a**a**a**az'] } }),
      'un-nombre-de-archivo-bastante-largo-para-el-patron.md': 'Tenés que verlo.\n',
    })

    const started = Date.now()
    cli(dir, ['--all'])

    assert.ok(Date.now() - started < 5000, 'debe resolver rápido, no hacer backtracking')
  })
})

describe('salida segura en GitHub Actions', () => {
  it('neutraliza comandos de workflow incrustados en el código', () => {
    const dir = repo({ 'doc.md': 'Tenés razon ::error file=x::FORJADO\n' })
    const { stdout } = cli(dir, ['--all', '--github'])

    assert.ok(
      !stdout.includes('::error file=x::FORJADO'),
      `no debe reproducir el comando crudo:\n${stdout}`,
    )
  })
})

describe('ejecución desde un subdirectorio', () => {
  it('corrige el archivo aunque el cwd no sea la raíz', () => {
    const dir = repo({ 'sub/x.md': 'x\n', 'docs/a.md': 'base\n' })
    write(dir, { 'docs/a.md': 'base\nTenés que verlo.\n' })
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    cli(join(dir, 'sub'), ['--staged', '--fix'])

    assert.equal(readFileSync(join(dir, 'docs/a.md'), 'utf8'), 'base\nTienes que verlo.\n')
  })

  it('encuentra la configuración de la raíz', () => {
    const dir = repo({
      'package.json': JSON.stringify({ voseo: { allow: ['tenés'] } }),
      'sub/x.md': 'x\n',
      'docs/a.md': 'base\n',
    })
    write(dir, { 'docs/a.md': 'base\nTenés que verlo.\n' })
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    const { stdout } = cli(join(dir, 'sub'), ['--staged', '--format', 'json'])

    assert.equal(JSON.parse(stdout).count, 0, 'el allow de la raíz debe aplicarse')
  })
})

describe('symlinks', () => {
  it('no lee a través de un symlink que sale del proyecto', () => {
    const outside = mkdtempSync(join(tmpdir(), 'voseo-out-'))
    writeFileSync(join(outside, 'secreto.txt'), 'Tenés la clave AKIA123.\n', 'utf8')

    const dir = repo({ 'base.md': 'x\n' })
    symlinkSync(join(outside, 'secreto.txt'), join(dir, 'link.md'))
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })
    execFileSync('git', ['commit', '-qm', 'link'], { cwd: dir, stdio: 'ignore' })

    const { stdout } = cli(dir, ['--all'])

    assert.ok(!stdout.includes('AKIA123'), `no debe filtrar el contenido:\n${stdout}`)
  })
})

describe('--all incluye archivos sin versionar', () => {
  it('revisa un repo sin ningún commit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'voseo-fresh-'))
    execFileSync('git', ['init', '-q'], { cwd: dir })
    write(dir, { 'doc.md': 'Tenés que verlo.\n' })

    assert.equal(cli(dir, ['--all', '--strict']).code, 1)
  })

  it('revisa un archivo nuevo sin agregar al índice', () => {
    const dir = repo({ 'base.md': 'x\n' })
    write(dir, { 'nuevo.md': 'Tenés que verlo.\n' })

    assert.equal(cli(dir, ['--all', '--strict']).code, 1)
  })

  it('respeta .gitignore', () => {
    const dir = repo({ 'base.md': 'x\n', '.gitignore': 'ignorado/\n' })
    write(dir, { 'ignorado/x.md': 'Tenés que verlo.\n' })

    assert.equal(cli(dir, ['--all', '--strict']).code, 0)
  })
})

describe('base inalcanzable', () => {
  it('explica qué hacer en vez de mostrar el error de git', () => {
    const dir = repo({ 'doc.md': 'x\n' })
    const { code, stdout } = cli(dir, ['--base', 'origin/no-existe'])

    assert.equal(code, 2)
    assert.match(stdout, /fetch-depth|no se encontró|no existe/i, `salida: ${stdout}`)
  })
})

describe('--fix deja el índice al autor', () => {
  it('corrige el disco y avisa que hay que indexar', () => {
    const dir = repo({ 'doc.md': 'base\n' })
    write(dir, { 'doc.md': 'base\nTenés que verlo.\n' })
    execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' })

    const { stdout } = cli(dir, ['--staged', '--fix'])

    assert.match(readFileSync(join(dir, 'doc.md'), 'utf8'), /Tienes que verlo/)
    assert.match(stdout, /índice/i, 'debe recordar que falta indexar')

    const staged = execFileSync('git', ['show', ':doc.md'], { cwd: dir, encoding: 'utf8' })
    assert.match(staged, /Tenés/, 'indexar es decisión del autor')
  })
})

describe('init', () => {
  it('funciona desde un subdirectorio', () => {
    const dir = repo({ 'sub/x.md': 'x\n' })
    const { code } = cli(join(dir, 'sub'), ['init'])

    assert.equal(code, 0)
    assert.ok(existsSync(join(dir, '.github/workflows/voseo.yml')), 'el workflow va en la raíz')
  })

  it('avisa cuando husky no está instalado', () => {
    const dir = repo({ 'x.md': 'x\n' })
    const { stdout } = cli(dir, ['init'])

    assert.match(stdout, /husky/i, `debe mencionar husky: ${stdout}`)
  })
})
