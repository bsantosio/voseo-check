/**
 * Garantías de seguridad: qué NO debe pasar nunca.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url))

function repo(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'voseo-safe-'))
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' })
  git('init', '-q')
  git('config', 'user.email', 'test@test.co')
  git('config', 'user.name', 'test')
  write(dir, files)
  git('add', '-A')
  git('commit', '-qm', 'init')
  return dir
}

function write(dir, files) {
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
}

function cli(cwd, args = []) {
  try {
    return { stdout: execFileSync('node', [CLI, ...args], { cwd, encoding: 'utf8' }), code: 0 }
  } catch (error) {
    return { stdout: `${error.stdout ?? ''}${error.stderr ?? ''}`, code: error.status }
  }
}

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' })

describe('--fix nunca toca líneas que el usuario no cambió', () => {
  it('se niega a corregir un archivo con cambios sin indexar', () => {
    const dir = repo({ 'guia.md': 'Cita: «vos querés la gloria»\nfin\n' })

    // Se indexa una línea nueva...
    write(dir, { 'guia.md': 'Hoy tenés que revisar\nCita: «vos querés la gloria»\nfin\n' })
    git(dir, 'add', 'guia.md')
    // ...y después se reordena el archivo sin indexar: las coordenadas del
    // índice ya no describen el archivo en disco.
    write(dir, { 'guia.md': 'Cita: «vos querés la gloria»\nHoy tenés que revisar\nfin\n' })

    cli(dir, ['--staged', '--fix'])

    const after = readFileSync(join(dir, 'guia.md'), 'utf8')
    assert.match(after, /vos querés la gloria/, 'la cita preexistente debe quedar intacta')
  })

  it('no indexa nada por su cuenta', () => {
    const dir = repo({ 'doc.md': 'base\n' })
    write(dir, { 'doc.md': 'base\nTenés que verlo.\n', 'otro.md': 'sin indexar\n' })
    git(dir, 'add', 'doc.md')

    cli(dir, ['--staged', '--fix'])

    const staged = git(dir, 'show', ':doc.md')
    assert.match(staged, /Tenés/, 'el índice no lo toca nadie más que el autor')
    assert.match(readFileSync(join(dir, 'doc.md'), 'utf8'), /Tienes/, 'el disco sí se corrige')
  })
})

describe('--fix reporta la verdad', () => {
  it('no cuenta como corregido lo que no pudo escribir', () => {
    const dir = repo({ 'a.md': 'Tenés uno.\n', 'b.md': 'Tenés dos.\n' })
    execFileSync('chmod', ['444', join(dir, 'b.md')])

    const { stdout, code } = cli(dir, ['--all', '--fix', '--strict'])

    assert.match(stdout, /1 corregido/, `no debe contar b.md: ${stdout}`)
    assert.notEqual(code, 0, 'un fallo de escritura no puede salir 0 con --strict')
  })

  it('distingue por qué omitió cada archivo', () => {
    const dir = repo({ 'a.md': 'Tenés uno.\n' })
    execFileSync('chmod', ['444', join(dir, 'a.md')])

    const { stdout } = cli(dir, ['--all', '--fix'])

    assert.doesNotMatch(stdout, /codificación/, `no es un problema de encoding: ${stdout}`)
  })
})

describe('detección sin puntos ciegos', () => {
  it('.gitattributes con -diff no apaga la revisión', () => {
    const dir = repo({ '.gitattributes': '*.md -diff\n', 'base.md': 'x\n' })
    write(dir, { 'nuevo.md': 'Tenés que verlo.\n' })
    git(dir, 'add', '-A')

    assert.equal(cli(dir, ['--staged', '--strict']).code, 1)
  })

  it('corrige texto en NFD', () => {
    const dir = repo({ 'base.md': 'x\n' })
    writeFileSync(join(dir, 'doc.md'), 'Vos tenés razón.\n'.normalize('NFD'), 'utf8')
    git(dir, 'add', '-A')

    cli(dir, ['--all', '--fix'])

    const after = readFileSync(join(dir, 'doc.md'), 'utf8').normalize('NFC')
    assert.match(after, /tienes/, 'debe corregir, no solo reportar')
  })
})

describe('exclusiones sin backtracking', () => {
  it('resuelve rápido un patrón con muchos comodines simples', () => {
    const dir = repo({
      'package.json': JSON.stringify({ voseo: { ignore: ['*a*a*a*a*a*a*a*a*a*a*a*a*z'] } }),
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.md': 'Tenés que verlo.\n',
    })

    const started = Date.now()
    cli(dir, ['--all'])

    assert.ok(Date.now() - started < 5000, 'el matcher debe ser lineal')
  })
})

describe('nunca escribe fuera del proyecto', () => {
  it('ignora un archivo bajo un directorio enlazado', () => {
    const outside = mkdtempSync(join(tmpdir(), 'voseo-outside-'))
    writeFileSync(join(outside, 'target.md'), 'Vos tenés razón.\n', 'utf8')

    const dir = repo({ 'base.md': 'x\n' })
    execFileSync('ln', ['-s', outside, join(dir, 'enlace')])
    git(dir, 'add', '-A')
    git(dir, 'commit', '-qm', 'link')

    cli(dir, ['--all', '--fix'])

    assert.equal(
      readFileSync(join(outside, 'target.md'), 'utf8'),
      'Vos tenés razón.\n',
      'el archivo de afuera no se toca',
    )
  })
})

describe('init no toca archivos ajenos', () => {
  it('no reescribe el package.json del proyecto', () => {
    const dir = repo({ 'base.md': 'x\n' })
    const original = '{\n\t"name": "x",\n\t"version": "1.0.0"\n}\n'
    writeFileSync(join(dir, 'package.json'), original, 'utf8')

    cli(dir, ['init', '--strict', '--yes'])

    assert.equal(readFileSync(join(dir, 'package.json'), 'utf8'), original)
  })

  it('falla limpio si no puede escribir, sin dejar a medias', () => {
    const dir = repo({ 'base.md': 'x\n' })
    mkdirSync(join(dir, '.github'), { recursive: true })
    writeFileSync(join(dir, '.github/workflows'), 'soy un archivo\n', 'utf8')

    const { code, stdout } = cli(dir, ['init', '--yes'])

    assert.equal(code, 2, `debe fallar con mensaje, no con stack: ${stdout}`)
    assert.doesNotMatch(stdout, /at Object|node:internal/, 'sin stack trace crudo')
  })
})

describe('exclusiones: semántica de gitignore', () => {
  it('un patrón sin barra final excluye lo que hay dentro', () => {
    const dir = repo({
      'package.json': JSON.stringify({ voseo: { ignore: ['generado'] } }),
      'generado/x.md': 'Tenés que verlo.\n',
    })

    assert.equal(cli(dir, ['--all', '--strict']).code, 0, 'generado/ debe quedar excluido')
  })
})

describe('--fix en modo base', () => {
  it('no corrige cuando el árbol difiere de HEAD', () => {
    const dir = repo({ 'f.md': 'Base: vos querés algo\nsegunda\n' })
    execFileSync('git', ['checkout', '-qb', 'rama'], { cwd: dir })
    write(dir, { 'f.md': 'Base: vos querés algo\nsegunda\nvos sabés la respuesta\n' })
    git(dir, 'add', '-A')
    git(dir, 'commit', '-qm', 'nuevo')
    // Ahora se indexa una línea al principio: las coordenadas de HEAD ya no valen.
    write(dir, { 'f.md': 'nueva\nBase: vos querés algo\nsegunda\nvos sabés la respuesta\n' })
    git(dir, 'add', 'f.md')

    cli(dir, ['--base', 'master', '--fix'])

    assert.match(
      readFileSync(join(dir, 'f.md'), 'utf8'),
      /Base: vos querés algo/,
      'la línea de la base no se toca',
    )
  })
})

describe('--strict no se ablanda al agregar --fix', () => {
  it('sale 1 si quedaron hallazgos sin revisar por estar sin indexar', () => {
    const dir = repo({ 'doc.md': 'base\n' })
    write(dir, { 'doc.md': 'base\nTenés que verlo.\n' })
    git(dir, 'add', 'doc.md')
    write(dir, { 'doc.md': 'base\nTenés que verlo.\nsin indexar\n' })

    const conFix = cli(dir, ['--staged', '--strict', '--fix']).code
    assert.notEqual(conFix, 0, '--fix no puede tragarse el hallazgo')
  })
})

describe('init: enlaces y mensajes', () => {
  it('no escribe a través de un enlace roto', () => {
    const outside = join(mkdtempSync(join(tmpdir(), 'voseo-dangling-')), 'destino')
    const dir = repo({ 'base.md': 'x\n' })
    mkdirSync(join(dir, '.husky'), { recursive: true })
    execFileSync('ln', ['-s', outside, join(dir, '.husky/pre-commit')])

    cli(dir, ['init', '--yes'])

    assert.ok(!existsSync(outside), 'no debe crear el destino del enlace')
  })

  it('indica la forma correcta para voseo.config.json', () => {
    const dir = mkdtempSync(join(tmpdir(), 'voseo-nopkg-'))
    execFileSync('git', ['init', '-q'], { cwd: dir })

    const { stdout } = cli(dir, ['init', '--strict', '--yes'])

    assert.doesNotMatch(stdout, /"voseo":\s*{\s*"strict"/, 'en ese archivo no va anidado')
  })

  it('no se confunde con el exec de husky', () => {
    const dir = repo({ 'base.md': 'x\n' })
    mkdirSync(join(dir, '.husky'), { recursive: true })
    writeFileSync(join(dir, '.husky/pre-commit'), '#!/bin/sh\nexec < /dev/tty\n', 'utf8')

    const { code } = cli(dir, ['init', '--yes'])

    assert.equal(code, 0, 'exec < /dev/tty no reemplaza el shell')
  })
})
