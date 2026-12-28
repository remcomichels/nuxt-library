import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { search, searchEntries } from '../apps/docs/app/utils/search.ts'

const LIBRARY = join(import.meta.dirname, '../library')
const items = readdirSync(LIBRARY).filter(name => !name.startsWith('_') && !name.includes('.'))
  .map(name => ({ name, meta: JSON.parse(readFileSync(join(LIBRARY, name, 'meta.json'), 'utf8')) }))
const entries = searchEntries([{ label: 'Installation', to: '/docs/installation' }], items)
/** The results as text: { Components: ['Gauge'], Variants: ['Gauge › Solid'] }. */
const find = query => Object.fromEntries(search(entries, query).map(group => [group.title, group.entries.map(entry => entry.path.join(' › '))]))

test('a component comes with its variants and settings, by group', () => {
  const found = find('gauge')
  assert.equal(found.Components[0], 'Gauge')
  assert.ok(found.Variants.includes('Gauge › Half circle'))
  assert.ok(found.Settings.every(path => path.startsWith('Gauge › ')))
  assert.deepEqual(Object.keys(found), ['Components', 'Variants', 'Settings'])
})
test('the best match is first, and capitals do not matter', () => {
  assert.equal(find('PIXEL r').Components[0], 'Pixel reveal')
  assert.equal(find('line').Components[0], 'Line')
  assert.deepEqual(find('install'), { 'Getting Started': ['Installation'] })
})
test('every word has to fit', () => {
  assert.deepEqual(find('candle cross').Variants, ['Candlestick › Big cross'])
  assert.deepEqual(find('gauge zzz'), {})
})
test('a category or a word from the description works too', () => {
  assert.ok(find('charts').Components.length >= 17)
  assert.ok(find('upload').Components.includes('Thinking orb'))
})
test('results point to the right place on the page', () => {
  const [group] = search(entries, 'gauge half')
  assert.equal(group.entries[0].to, '/docs/components/gauge-chart#variant-half-circle')
  assert.equal(new Set(entries.map(entry => entry.to)).size, entries.length, 'no two entries with the same address')
})
test('without a word there are no results', () => assert.deepEqual(find('  '), {}))
