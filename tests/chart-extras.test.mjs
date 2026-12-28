import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// The helpers import each other without .ts, as in a website.
registerHooks({ resolve: (name, context, next) => next(/^\.\/\w+$/.test(name) ? `${name}.ts` : name, context) })
const { changeText, ditherPath, placeBand, placeGoal, placeNote, placeValues, trendOf } = await import('../library/_shared/chartExtras.ts')

const area = { left: 0, right: 300, top: 0, bottom: 200 }

test('trendOf finds the straight line, also with missing values', () => {
  assert.deepEqual(trendOf([1, 2, 3, 4]), { from: 1, to: 4 })
  assert.deepEqual(trendOf([10, NaN, 6, NaN, 2]), { from: 10, to: 2 })
  assert.equal(trendOf([5, NaN]), null)
  assert.equal(trendOf([]), null)
})
test('placeBand cuts off at the plot, runs to the edge and works backwards', () => {
  const toY = value => 200 - value
  const xOf = name => ({ Feb: 100, Apr: 200 })[name]
  assert.deepEqual(placeBand({ from: 50, to: 100 }, area, toY, xOf), { left: 0, right: 300, top: 100, bottom: 150 })
  assert.deepEqual(placeBand({ from: 100, to: 50 }, area, toY, xOf), { left: 0, right: 300, top: 100, bottom: 150 })
  assert.deepEqual(placeBand({ from: 150 }, area, toY, xOf), { left: 0, right: 300, top: 0, bottom: 50 })
  assert.deepEqual(placeBand({ axis: 'x', from: 'Feb', to: 'Apr' }, area, toY, xOf), { left: 100, right: 200, top: 0, bottom: 200 })
  assert.deepEqual(placeBand({ axis: 'x', to: 'Feb' }, area, toY, xOf), { left: 0, right: 100, top: 0, bottom: 200 })
  assert.equal(placeBand({ axis: 'x', from: 'Nope' }, area, toY, xOf), null)
  assert.equal(placeBand({ from: 300, to: 400 }, area, toY, xOf), null)
})
test('placeValues never puts labels on each other or on a point, and keeps the last value', () => {
  const points = Array.from({ length: 40 }, (_, i) => ({ x: i * 7.5, y: 100 + Math.sin(i / 3) * 60 }))
  const labels = placeValues([{ points, texts: points.map((_, i) => `${1000 + i}`) }], area)
  assert.ok(labels.length > 3 && labels.length < 40)
  assert.ok(labels.some(label => label.text === '1039'))
  labels.forEach((a, i) => labels.slice(i + 1).forEach(b => assert.ok(Math.abs(a.x - b.x) >= 28 || Math.abs(a.y - b.y) >= 14)))
  assert.deepEqual(placeValues([{ points: [{ x: 5, y: NaN }], texts: ['–'] }], area), [])
})
test('placeNote stays in the plot and goes below a point near the top', () => {
  assert.equal(placeNote({ x: 0, y: 100 }, 'A long story', area).x > 40, true)
  assert.equal(placeNote({ x: 100, y: 10 }, 'Top', area).below, true)
  assert.equal(placeNote({ x: 100, y: 150 }, 'Low', area).below, false)
})
test('changeText', () => {
  assert.equal(changeText(1200, 1620), '+420 (+35%)')
  assert.equal(changeText(200, 150), '−50 (−25%)')
  assert.equal(changeText(0, 5), '+5')
  assert.equal(changeText(-100, -50), '+50 (+50%)')
  assert.equal(changeText(5, 5), '0 (0%)')
  // From profit to loss a percentage says nothing.
  assert.equal(changeText(4700, -900), '−5,600')
  assert.equal(changeText(NaN, 5), '–')
})
test('ditherPath gets emptier downwards and never grows out of hand', () => {
  const count = path => path.split('M').length - 1
  assert.equal(count(ditherPath(12, 1, 1)), 16)
  assert.equal(ditherPath(12, 0, 0), '')
  const rows = [...ditherPath(120, 0.9, 0).matchAll(/M\d+,(\d+)/g)].map(match => Number(match[1]))
  assert.ok(rows.filter(y => y < 60).length > rows.filter(y => y >= 60).length * 1.8)
  assert.ok(count(ditherPath(1e6, 1, 1)) <= 1600)
})

test('placeGoal finds a free place along the line, for a text of 80 wide', () => {
  const bar = (left, right, top = 0) => ({ left, right, top, bottom: 200 })
  // Nothing in the way: at the start, above the line.
  assert.deepEqual(placeGoal(100, 80, area, []), { x: 4, below: false, fits: true })
  // A bar that stays below the text is not in the way.
  assert.deepEqual(placeGoal(100, 80, area, [bar(0, 60, 98)]), { x: 4, below: false, fits: true })
  // The start is taken, the end is free.
  assert.deepEqual(placeGoal(100, 80, area, [bar(0, 60)]), { x: 216, below: false, fits: true })
  // Only free in the middle.
  assert.deepEqual(placeGoal(100, 80, area, [bar(200, 300), bar(0, 60)]), { x: 66, below: false, fits: true })
  // Taken above the line, free below it.
  assert.deepEqual(placeGoal(100, 80, area, [{ left: 0, right: 300, top: 0, bottom: 95 }]), { x: 4, below: true, fits: true })
  // No room above the line, or below it.
  assert.equal(placeGoal(6, 80, area, []).below, true)
  assert.equal(placeGoal(195, 80, area, []).below, false)
  // Free nowhere: in the widest gap, and never outside the plot.
  assert.deepEqual(placeGoal(100, 80, area, [bar(0, 100), bar(150, 300)]), { x: 85, below: false, fits: false })
  const { x } = placeGoal(100, 80, area, [bar(0, 280)])
  assert.ok(x >= 4 && x <= 216)
})
