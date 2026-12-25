import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { run } from '../bin/remco.mjs'

let base, root, site, output, installs

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}
const remco = (...argv) => run(argv, {
  cwd: site,
  root,
  install: (cwd, packages) => installs.push(packages),
  log: line => output.push(line),
})
const copied = path => join(site, 'app/components/remco', path)
const said = () => output.join('\n')

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'remco-'))
  root = join(base, 'library')
  site = join(base, 'site')
  output = []
  installs = []
  write(join(root, '_shared/useRaf.ts'), 'raf v1')
  write(join(root, 'marquee/Marquee.vue'), 'marquee v1')
  write(join(root, 'marquee/demo.vue'), 'demo')
  write(join(root, 'marquee/meta.json'), JSON.stringify({
    title: 'Marquee', description: 'An endless strip.', shared: ['useRaf'], dependencies: { gsap: '^3.14.2' },
  }))
  write(join(site, 'package.json'), '{"dependencies":{}}')
})
afterEach(() => rmSync(base, { recursive: true }))

test('add copies the component and its shared helper, not meta or demo', () => {
  assert.equal(remco('add', 'marquee'), 0)
  assert.equal(readFileSync(copied('marquee/Marquee.vue'), 'utf8'), 'marquee v1')
  assert.equal(readFileSync(copied('_shared/useRaf.ts'), 'utf8'), 'raf v1')
  assert.equal(existsSync(copied('marquee/meta.json')), false)
  assert.equal(existsSync(copied('marquee/demo.vue')), false)
})

test('add installs a missing dependency', () => {
  remco('add', 'marquee')
  assert.deepEqual(installs, [['gsap@^3.14.2']])
})

test('add leaves an existing dependency alone', () => {
  write(join(site, 'package.json'), '{"dependencies":{"gsap":"^3.12.0"}}')
  remco('add', 'marquee')
  assert.deepEqual(installs, [])
})

test('add outside a project writes nothing', () => {
  rmSync(join(site, 'package.json'))
  assert.equal(remco('add', 'marquee'), 1)
  assert.equal(existsSync(join(site, 'app')), false)
  assert.match(said(), /package\.json/)
})

test('add keeps an edited copy and names the file', () => {
  remco('add', 'marquee')
  writeFileSync(copied('marquee/Marquee.vue'), 'my edit')
  output = []
  assert.equal(remco('add', 'marquee'), 1)
  assert.equal(readFileSync(copied('marquee/Marquee.vue'), 'utf8'), 'my edit')
  assert.match(said(), /Marquee\.vue/)
})

test('add --force replaces an edited copy', () => {
  remco('add', 'marquee')
  writeFileSync(copied('marquee/Marquee.vue'), 'my edit')
  assert.equal(remco('add', 'marquee', '--force'), 0)
  assert.equal(readFileSync(copied('marquee/Marquee.vue'), 'utf8'), 'marquee v1')
})

test('add keeps an edited shared helper and names it', () => {
  write(copied('_shared/useRaf.ts'), 'my raf')
  assert.equal(remco('add', 'marquee'), 0)
  assert.equal(readFileSync(copied('_shared/useRaf.ts'), 'utf8'), 'my raf')
  assert.match(said(), /useRaf\.ts/)
})

test('add --force replaces an edited shared helper', () => {
  write(copied('_shared/useRaf.ts'), 'my raf')
  remco('add', 'marquee', '--force')
  assert.equal(readFileSync(copied('_shared/useRaf.ts'), 'utf8'), 'raf v1')
})

test('an unknown item lists the available names', () => {
  assert.equal(remco('add', 'nope'), 1)
  assert.match(said(), /marquee/)
})

test('a path is not accepted as an item name', () => {
  write(join(base, 'outside/meta.json'), '{}')
  assert.equal(remco('add', '../outside'), 1)
  assert.equal(existsSync(join(site, 'app')), false)
})

test('list prints every item with its description', () => {
  assert.equal(remco('list'), 0)
  assert.match(said(), /marquee.*An endless strip\./)
  assert.doesNotMatch(said(), /_shared/)
})

test('add takes several names; one that fails does not stop the others', () => {
  write(join(root, 'tilt/Tilt.vue'), 'tilt v1')
  write(join(root, 'tilt/meta.json'), JSON.stringify({ title: 'Tilt', description: 'Leans.', shared: [], dependencies: {} }))
  assert.equal(remco('add', 'marquee', 'nope', 'tilt'), 1)
  assert.ok(existsSync(copied('marquee/Marquee.vue')))
  assert.ok(existsSync(copied('tilt/Tilt.vue')))
  assert.match(said(), /"nope" is not in the library/)
  assert.equal(remco('add', 'marquee', 'tilt'), 0)
})

test('--force names the shared helper it replaces', () => {
  remco('add', 'marquee')
  write(copied('_shared/useRaf.ts'), 'my raf')
  output.length = 0
  assert.equal(remco('add', 'marquee', '--force'), 0)
  assert.match(said(), /replaced your version of app\/components\/remco\/_shared\/useRaf\.ts/)
})

test('without --force an edited shared helper is named next to the edited item', () => {
  remco('add', 'marquee')
  write(copied('_shared/useRaf.ts'), 'my raf')
  write(copied('marquee/Marquee.vue'), 'mine')
  output.length = 0
  assert.equal(remco('add', 'marquee'), 1)
  assert.match(said(), /_shared\/useRaf\.ts \(also used by other components\)/)
})

test('an older dependency is kept, but named', () => {
  write(join(site, 'package.json'), '{"dependencies":{"gsap":"^3.12.0"}}')
  assert.equal(remco('add', 'marquee'), 0)
  assert.deepEqual(installs, [])
  assert.match(said(), /marquee needs gsap \^3\.14\.2, but this website has \^3\.12\.0/)
  assert.match(said(), /npm install gsap@\^3\.14\.2/)
})

test('a newer or unreadable dependency version is not mentioned', () => {
  for (const range of ['^3.15.0', '4.0.0', 'latest']) {
    write(join(site, 'package.json'), JSON.stringify({ dependencies: { gsap: range } }))
    output.length = 0
    remco('add', 'marquee')
    assert.doesNotMatch(said(), /needs/, range)
  }
})
