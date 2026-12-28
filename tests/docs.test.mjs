import assert from 'node:assert/strict'
import { test } from 'node:test'
import { componentNav } from '../apps/docs/app/utils/componentNav.ts'
import { tagSnippet, usageSnippet } from '../apps/docs/app/utils/usageSnippet.ts'

const meta = {
  slot: 'Selected work',
  settings: [
    { name: 'speed', type: 'number', default: 20 },
    { name: 'dotSize', type: 'number', default: 1 },
    { name: 'paused', type: 'boolean', default: false },
    { name: 'flipOnScroll', type: 'boolean', default: true },
    { name: 'label', type: 'text' },
    { name: 'options', type: 'advanced' },
  ],
}

test('defaults are left out', () => {
  assert.equal(usageSnippet('marquee', meta, { speed: 20, paused: false, flipOnScroll: true }), '<RemcoMarquee>Selected work</RemcoMarquee>')
})
test('numbers and booleans are bound, names are kebab-case', () => {
  assert.equal(
    usageSnippet('marquee', meta, { speed: 40, dotSize: 2, paused: true }),
    '<RemcoMarquee :speed="40" :dot-size="2" paused>Selected work</RemcoMarquee>',
  )
  assert.match(usageSnippet('marquee', meta, { flipOnScroll: false }), / :flip-on-scroll="false">/)
})
test('text is escaped and an emptied text is left out', () => {
  assert.match(usageSnippet('marquee', meta, { label: 'say "hi" & go' }), / label="say &quot;hi&quot; &amp; go">/)
  assert.doesNotMatch(usageSnippet('marquee', meta, { label: '' }), /label/)
})
test('the short code of a variant is only the tag', () => {
  const chart = { slot: '', settings: [{ name: 'data', type: 'advanced', bind: 'data' }, { name: 'brush', type: 'boolean', default: false }], usage: { script: 'const data = []' } }
  assert.equal(tagSnippet('line-chart', chart, { brush: true }), '<RemcoLineChart :data="data" brush />')
})
test('a line that gets too long is split', () => {
  const glass = { slot: '<p style="margin: 0; padding: 32px">Your content</p>', settings: [{ name: 'blur', type: 'number', default: 8 }] }
  assert.equal(tagSnippet('glass', glass, { blur: 16 }), '<RemcoGlass :blur="16">\n  <p style="margin: 0; padding: 32px">Your content</p>\n</RemcoGlass>')
  const globe = { slot: '', settings: ['color', 'markerColor', 'glowColor'].map(name => ({ name, type: 'text' })) }
  assert.equal(
    tagSnippet('globe', globe, { color: '#8fd3ff', markerColor: '#ffffff', glowColor: 'rebeccapurple' }),
    '<RemcoGlobe\n  color="#8fd3ff"\n  marker-color="#ffffff"\n  glow-color="rebeccapurple"\n/>',
  )
})
test('without slot text the tag closes itself', () => {
  assert.equal(usageSnippet('thinking-orb', { ...meta, slot: '' }, {}), '<RemcoThinkingOrb />')
})
test('many settings go on their own lines', () => {
  assert.equal(
    usageSnippet('marquee', { ...meta, slot: '' }, { speed: 1, dotSize: 2, paused: true, flipOnScroll: false }),
    '<RemcoMarquee\n  :speed="1"\n  :dot-size="2"\n  paused\n  :flip-on-scroll="false"\n/>',
  )
})

test('the menu groups items by category and hides planned ones that exist', () => {
  const nav = componentNav(
    [{ name: 'marquee', title: 'Marquee', category: 'Motion' }, { name: 'tilt-card', title: 'Tilt card', category: 'Odd' }],
    [{ category: 'Motion', labels: ['Marquee', 'Globe'] }, { category: 'Charts', labels: ['Bar'] }],
  )
  assert.deepEqual(nav, [
    { title: 'Motion', links: [{ label: 'Marquee', to: '/docs/components/marquee' }], planned: ['Globe'] },
    { title: 'Odd', links: [{ label: 'Tilt card', to: '/docs/components/tilt-card' }], planned: [] },
    { title: 'Charts', links: [], planned: ['Bar'] },
  ])
})

test('an example value is shown until the setting has a value of its own', () => {
  const video = { slot: '', settings: [{ name: 'src', type: 'text', example: '/video.mp4' }] }
  assert.equal(usageSnippet('video-scrub', video, {}), '<RemcoVideoScrub src="/video.mp4" />')
  assert.equal(usageSnippet('video-scrub', video, { src: '/a.mp4' }), '<RemcoVideoScrub src="/a.mp4" />')
  const number = { slot: '', settings: [{ name: 'value', type: 'number', default: 1250, example: 1250 }] }
  assert.equal(usageSnippet('count-up', number, { value: 1250 }), '<RemcoCountUp :value="1250" />')
})
test('slot content of several lines goes on its own lines', () => {
  assert.equal(usageSnippet('stack', { settings: [], slot: '<p>1</p>\n<p>2</p>' }, {}), '<RemcoStack>\n  <p>1</p>\n  <p>2</p>\n</RemcoStack>')
})

test('usage code shows an example of a setting without a playground control', () => {
  const card = { slot: '', settings: [{ name: 'label', type: 'advanced', example: 'Project' }, { name: 'ease', type: 'advanced', default: 'ease' }] }
  assert.equal(usageSnippet('card', card, {}), '<RemcoCard label="Project" />')
})
test('usage code includes the script and extra template code an item needs', () => {
  const toast = { slot: '', settings: [], usage: { script: "const { show } = useToast()", after: '<button>Save</button>' } }
  assert.equal(usageSnippet('toast', toast, {}), `<script setup lang="ts">
const { show } = useToast()
</script>

<template>
  <RemcoToast />
  <button>Save</button>
</template>`)
})
test('a setting can be bound to a variable from the script', () => {
  const chart = { slot: '', settings: [{ name: 'chartData', type: 'advanced', bind: 'data' }] }
  assert.equal(usageSnippet('chart', chart, {}), '<RemcoChart :chart-data="data" />')
})
test('a planned chart disappears when an item has its title', () => {
  const nav = componentNav([{ name: 'line-chart', title: 'Line', category: 'Charts' }], [{ category: 'Charts', labels: ['Line', 'Bar'] }])
  assert.deepEqual(nav[0].planned, ['Bar'])
})

test('a new component is marked in the menu', () => {
  const nav = componentNav([{ name: 'sparkline', title: 'Sparkline', category: 'Charts', isNew: true }, { name: 'line-chart', title: 'Line', category: 'Charts' }], [])
  assert.deepEqual(nav[0].links, [
    { label: 'Sparkline', to: '/docs/components/sparkline', isNew: true },
    { label: 'Line', to: '/docs/components/line-chart' },
  ])
})
