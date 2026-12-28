import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arcPath, curveAt, enter, formatCompact, linear, linePath, magnet, nearest, niceScale, onCircle, pickLabels } from '../library/_shared/chart.ts'

test('scales go to round numbers around the data', () => {
  assert.deepEqual(niceScale(3, 97), { min: 0, max: 100, ticks: [0, 20, 40, 60, 80, 100] })
  assert.deepEqual(niceScale(0, 0.3, 3).ticks, [0, 0.1, 0.2, 0.3])
  const { min, max, ticks } = niceScale(-35, 60)
  assert.ok(min <= -35 && max >= 60 && ticks.includes(0))
})
test('scales survive flat, empty and reversed data', () => {
  for (const pair of [[0, 0], [5, 5], [-5, -5], [Infinity, -Infinity], [NaN, NaN], [10, 0]]) {
    const { min, max, ticks } = niceScale(...pair)
    assert.ok(min < max && ticks.length > 1 && ticks.every(Number.isFinite), `${pair}`)
  }
  assert.equal(linear([5, 5], [0, 100])(5), 50)
  assert.equal(linear([0, 10], [100, 0])(2.5), 75)
})
test('a smooth line never goes beyond its points', () => {
  const ys = [0, 0, 100, 100, 20, 21, 90]
  const path = linePath(ys.map((y, i) => ({ x: i * 10, y })))
  const numbers = path.match(/-?[\d.]+,-?[\d.]+/g).map(pair => Number(pair.split(',')[1]))
  assert.ok(Math.min(...numbers) >= 0 && Math.max(...numbers) <= 100)
})
test('missing values leave a gap, and a lonely point stays a dot', () => {
  const path = linePath([{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: NaN }, { x: 3, y: 4 }], 'straight')
  assert.equal(path, 'M0,1L1,2M3,4h0')
  assert.equal(linePath([]), '')
})
test('arcs start at the top and a full circle is drawn whole', () => {
  assert.deepEqual(Object.values(onCircle(50, 50, 50, 0)).map(Math.round), [50, 0])
  assert.deepEqual(Object.values(onCircle(50, 50, 50, 0.25)).map(Math.round), [100, 50])
  assert.equal(arcPath(0, 0, 0, 10, 0.2, 0.2), '')
  assert.equal(arcPath(0, 0, 5, 10, 0, 1).match(/A/g).length, 4)
  assert.doesNotMatch(arcPath(0, 0, 5, 10, 0, 3), /NaN/)
})
test('circle positions are the same on the server and in the browser', () => {
  for (let turn = 0; turn < 1; turn += 0.013) assert.match(`${onCircle(195.5, 170, 131.7, turn).x}`, /^\d+(\.\d{1,4})?$/)
})
test('labels, nearest point, numbers and entrance', () => {
  assert.deepEqual(pickLabels(12, 600, 40), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.deepEqual(pickLabels(12, 240, 40), [0, 2, 4, 6, 8, 10])
  assert.deepEqual(pickLabels(0, 240, 40), [])
  assert.equal(nearest([0, 10, 20], 14), 1)
  assert.equal(nearest([], 14), null)
  assert.deepEqual([950, 9500, 12_900, 1_250_000, -2_000_000].map(formatCompact), ['950', '9,500', '12.9K', '1.25M', '−2M'])
  assert.equal(enter(0, 0, 5), 0)
  assert.equal(enter(1, 4, 5), 1)
  assert.ok(enter(0.5, 0, 5) > enter(0.5, 4, 5))
})

test('curveAt gives the height of the drawn line between two points', () => {
  const points = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }]
  assert.equal(curveAt(points, 5), 6.25)
  assert.equal(curveAt(points, 10), 10)
  assert.equal(curveAt(points, 2, 'straight'), 2)
  assert.ok(curveAt(points, 9) > 9) // round at the peak
  assert.equal(curveAt(points, -5), 0) // outside: the nearest end
  assert.ok(Number.isNaN(curveAt([{ x: 0, y: 1 }, { x: 10, y: Number.NaN }, { x: 20, y: 1 }], 5)))
  assert.ok(Number.isNaN(curveAt([], 5)))
})

test('the natural curve is rounder: it goes past a peak, but equal points stay flat', () => {
  const points = [0, 10, 0, 0, 0].map((y, i) => ({ x: i * 10, y }))
  const highest = curve => Math.max(...Array.from({ length: 41 }, (_, x) => curveAt(points, x, curve)))
  assert.equal(highest('smooth'), 10)
  assert.ok(highest('natural') > 10 && highest('natural') < 12, String(highest('natural')))
  assert.equal(curveAt(points, 25, 'natural'), 0)
  assert.equal(curveAt(points, 35, 'natural'), 0)
  assert.match(linePath(points, 'natural'), /C[^C]*30,0C[^C]*40,0$/)
  assert.doesNotMatch(linePath([{ x: 0, y: 1 }, { x: 0, y: 2 }, { x: 5, y: 3 }], 'natural'), /NaN|Infinity/)
})

test('magnet follows the mouse, but stays close to the points', () => {
  const xs = [0, 100, 200]
  assert.deepEqual([magnet(xs, -20), magnet(xs, 100), magnet(xs, 150), magnet(xs, 300)], [0, 100, 150, 200])
  assert.ok(magnet(xs, 110) > 100 && magnet(xs, 110) < 110)
})
