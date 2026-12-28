import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { validateItem } from '../scripts/check.mjs'
import { createItem } from '../scripts/new.mjs'

let root, meta, vue

function write(path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}
/** Writes the item as it stands now and returns its problems as one string. */
function problems(files = {}) {
  write('marquee/Marquee.vue', vue)
  write('marquee/demo.vue', '<template><div /></template>')
  write('marquee/meta.json', JSON.stringify(meta))
  for (const [path, content] of Object.entries(files)) write(path, content)
  return validateItem(root, 'marquee').join('\n')
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'remco-'))
  write('_shared/useRaf.ts', 'export const useRaf = () => {}')
  meta = {
    title: 'Marquee', category: 'Motion', description: 'A strip.', howItWorks: 'It moves.', useWhen: 'Logos.',
    dependencies: {}, shared: ['useRaf'],
    settings: [{ name: 'speed', type: 'number', default: 20, min: 0, max: 200, description: 'Pixels per second.' }],
    cssVariables: [{ name: '--remco-marquee-gap', default: '2rem', description: 'Space.' }],
  }
  vue = `<script setup lang="ts">
import { ref } from 'vue'
import { useRaf } from '../_shared/useRaf'
withDefaults(defineProps<{ speed?: number }>(), { speed: 20 })
const el = ref(useRaf())
</script>
<template><div :data-el="el" /></template>
<style scoped>div { gap: var(--remco-marquee-gap, 2rem) }</style>`
})
afterEach(() => rmSync(root, { recursive: true }))

test('a complete item has no problems', () => assert.equal(problems(), ''))
test('an empty explanation', () => {
  meta.howItWorks = ' '
  assert.match(problems(), /howItWorks/)
})
test('a setting without a prop', () => {
  meta.settings.push({ name: 'color', type: 'color', description: 'Colour.' })
  assert.match(problems(), /color/)
})
test('a prop without a setting', () => {
  meta.settings = []
  assert.match(problems(), /speed/)
})
test('a setting with an unknown type', () => {
  meta.settings[0].type = 'slider'
  assert.match(problems(), /speed.*slider/)
})
test('a number without a range', () => {
  delete meta.settings[0].max
  assert.match(problems(), /speed.*max/)
})
test('a choice without options', () => {
  meta.settings[0] = { name: 'speed', type: 'choice', description: 'x' }
  assert.match(problems(), /speed.*options/)
})
test('an undeclared package', () => {
  vue = vue.replace(`import { ref } from 'vue'`, `import { ref } from 'vue'\nimport { ScrollTrigger } from 'gsap/ScrollTrigger'`)
  assert.match(problems(), /gsap/)
  meta.dependencies = { gsap: '^3.14.2' }
  assert.equal(problems(), '')
})
test('an import from another item', () => {
  vue = vue.replace(`import { ref } from 'vue'`, `import { ref } from 'vue'\nimport X from '../other/X.vue'`)
  assert.match(problems(), /\.\.\/other\/X\.vue/)
})
test('a UI library as dependency', () => {
  meta.dependencies = { 'reka-ui': '^2.13.0' }
  assert.match(problems(), /reka-ui/)
})
test('a shared helper that does not exist', () => {
  meta.shared.push('useNope')
  assert.match(problems(), /useNope/)
})
test('a shared helper that is imported but not listed', () => {
  meta.shared = []
  assert.match(problems(), /useRaf/)
})
test('a shared helper that needs an unlisted helper', () => {
  assert.match(problems({
    '_shared/useRaf.ts': `import { useOther } from './useOther'`,
    '_shared/useOther.ts': '',
  }), /useOther/)
})
test('a component not named after its folder', () => {
  problems()
  rmSync(join(root, 'marquee/Marquee.vue'))
  assert.match(validateItem(root, 'marquee').join('\n'), /Marquee\.vue/)
})
test('a CSS variable without a fallback', () => {
  vue = vue.replace(', 2rem)', ')')
  assert.match(problems(), /--remco-marquee-gap.*fallback/)
})
test('an undocumented CSS variable', () => {
  meta.cssVariables = []
  assert.match(problems(), /--remco-marquee-gap/)
})
test('a new item only lacks its texts', () => {
  createItem(root, 'tilt-card')
  const found = validateItem(root, 'tilt-card')
  assert.ok(existsSync(join(root, 'tilt-card/TiltCard.vue')))
  assert.ok(found.length > 0)
  for (const problem of found) assert.match(problem, /is empty/)
})
test('new refuses an existing or malformed name', () => {
  createItem(root, 'tilt-card')
  assert.throws(() => createItem(root, 'tilt-card'), /already exists/)
  assert.throws(() => createItem(root, 'TiltCard'), /lowercase/)
  assert.throws(() => createItem(root, '../x'), /lowercase/)
  // Nuxt would name this one RemcoGallery3dGallery3d.
  assert.throws(() => createItem(root, 'gallery-3d'), /number/)
})

test('a template attribute called from is not an import', () => {
  vue = vue.replace(':data-el="el"', ':data-from="from" class="box"')
  assert.equal(problems(), '')
})
test('a required prop without an example, so the documented code would not work', () => {
  vue = vue.replace('speed?: number', 'speed: number').replace('{ speed: 20 }', '{}')
  assert.match(problems(), /speed is required, so it needs an "example"/)
  meta.settings[0].example = 20
  assert.equal(problems(), '')
})
test('a variant uses settings that exist, with values the playground can show', () => {
  const demo = { 'marquee/demo.vue': '<script setup>defineProps<{ title?: string }>()</script>' }
  meta.variants = [{ name: 'Fast', title: 'One', settings: { speed: 80 } }]
  assert.equal(problems(demo), '')
  meta.variants = [{ name: ' ', title: 'One', settings: { speed: 80 } }]
  assert.match(problems(), /variant without a name/)
  meta.variants = [{ name: 'Odd', title: 'One', settings: { colour: 'red' } }]
  assert.match(problems(), /variant Odd.*colour/)
  meta.variants = [{ name: 'Wild', title: 'One', settings: { speed: 900 } }]
  assert.match(problems(), /variant Wild.*speed/)
  meta.variants = [{ name: 'Same', title: 'One', settings: { speed: 20 } }]
  assert.match(problems(), /variant Same.*default/)
})
test('every variant has its own title, and the demo shows it', () => {
  meta.variants = [{ name: 'Fast', title: 'Hurry up', settings: { speed: 80 } }, { name: 'Slow', title: 'Hurry up', settings: { speed: 5 } }]
  assert.match(problems(), /variant Slow.*title/)
  assert.match(problems(), /demo\.vue.*title/)
  delete meta.variants[1].title
  assert.match(problems(), /variant Slow.*title/)
})
