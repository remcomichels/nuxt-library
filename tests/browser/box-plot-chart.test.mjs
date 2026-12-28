import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boxStats, carry } from '../../library/box-plot-chart/boxes.ts'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const A = [{ key: 'a', label: 'A' }]
const AB = [...A, { key: 'b', label: 'B' }]
const DATA = [
  { team: 'One', a: [0, 10, 20, 30, 40, 100], b: [5, 15, 25] },
  { team: 'Two', a: { min: 10, q1: 20, median: 30, q3: 40, max: 50, outliers: [90] }, b: null },
  { team: 'Three', a: [-20, 0, 20], b: [7] },
]
const NAMES = ['Lantern makers of the old harbour', 'Night bakery', 'Rooftop observatory and garden', 'Tidal swimming school']
const LONG = NAMES.map((team, i) => ({ team, a: [i * 1e9, i * 2e9 + 5, 7, -4e8], b: [1, 2, 3] }))

async function withChart(options, run) {
  const item = await openItem('box-plot-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const BASE = { data: DATA, x: 'team', series: A, format: undefined }
const still = settings => ({ reducedMotion: true, settings: { ...BASE, ...settings } })
const set = async (page, settings) => {
  await page.evaluate(value => remco.set({ format: undefined, ...value }), { ...BASE, ...settings })
  await page.waitForTimeout(80)
}
/** The parts of every drawn box, in pixels of the chart. */
const boxes = page => page.$$eval('.box', all => all.map((box) => {
  const part = (name) => {
    const mark = box.querySelector(name)
    if (!mark?.getAttribute('d')) return null
    const { x, y, width, height } = mark.getBBox()
    return { x, y, width, height, right: x + width, bottom: y + height }
  }
  return { body: part('.body-shape'), whiskers: part('.whiskers'), median: part('.median'), outliers: part('.outliers'), mean: part('.mean'), points: part('.points') }
}))
const near = (a, b, message, slack = 0.3) => assert.ok(Math.abs(a - b) <= slack, `${message ?? ''} ${a} is not ${b}`)

test('the numbers of a box', () => {
  const list = boxStats([100, 0, 40, null, 10, 30, 20, Number.NaN], 'iqr')
  assert.deepEqual([list.low, list.q1, list.median, list.q3, list.high, list.count], [0, 12.5, 25, 37.5, 40, 6])
  assert.deepEqual(list.outliers, [100])
  near(list.mean, 200 / 6)
  assert.deepEqual([boxStats([100, 0, 40], 'range').high, boxStats([100, 0, 40], 'range').outliers.length], [100, 0])
  const own = { min: 1, q1: 2, median: 3, q3: 4, max: 5, outliers: [9, -4] }
  assert.deepEqual([boxStats(own, 'iqr').low, boxStats(own, 'iqr').high, boxStats(own, 'iqr').outliers], [1, 5, [-4, 9]])
  assert.deepEqual([boxStats(own, 'range').low, boxStats(own, 'range').high, boxStats(own, 'range').outliers], [-4, 9, []])
  for (const nothing of [null, undefined, [], [null], 'text', {}, { min: 1 }]) assert.equal(boxStats(nothing, 'iqr'), null)
  // The nearest value can be on the wrong side of the quartile: a whisker never runs into the box.
  const odd = boxStats([0, 100, 100, 100], 'iqr')
  assert.ok(odd.low <= odd.q1)
  assert.equal(boxStats([1e308, 1e308], 'iqr').mean, 1e308)
})

test('a dot travels along with its box', () => {
  const from = [0, 10, 20, 30, 40]
  assert.equal(carry(20, from, [100, 110, 120, 130, 140]), 120)
  assert.equal(carry(15, from, [0, 10, 30, 30, 40]), 20)
  assert.equal(carry(50, from, [0, 10, 20, 30, 60]), 70)
  assert.equal(carry(-5, from, [3, 10, 20, 30, 60]), -2)
  assert.ok(Number.isFinite(carry(4, [4, 4, 4, 4, 4], [1, 2, 3, 4, 5])))
})

test('the server HTML holds every box, its name and its numbers', async () => {
  const html = await renderOnServer('box-plot-chart')
  assert.ok(html.match(/class="body-shape"/g).length >= 5)
  assert.match(html, /Median<\/th>/)
  assert.match(html, /<td[^>]*>\d+ min<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('the browser takes over the server HTML', () => withChart({ hydrate: true }, async () => {}))

test('boxes, whiskers and outliers stand at their values', () => withChart(still(), async (page) => {
  const [one, two, three] = await boxes(page)
  // The scale runs over -20 … 100: measure a unit from the second box, 20 to 40.
  const unit = two.body.height / 20
  near(one.body.height, 25 * unit, 'box')
  near(one.whiskers.height, 40 * unit, 'whiskers')
  near(two.whiskers.height, 40 * unit, 'whiskers of a summary')
  near(three.whiskers.height, 40 * unit)
  near(two.median.y + two.median.height / 2, two.body.y + two.body.height / 2, 'median')
  const middle = box => box.y + box.height / 2
  near(middle(one.outliers), middle(two.outliers) - 10 * unit, 'outliers')
  near(two.body.width, 40, 'never thicker than thickness')
  assert.equal(one.mean, null)
  assert.equal(one.points, null)

  await set(page, { whisker: 'range', mean: true })
  const [all] = await boxes(page)
  assert.equal(all.outliers, null)
  assert.ok(all.whiskers.height > all.body.height * 3)
  assert.ok(all.mean)

  await set(page, { direction: 'horizontal', points: true })
  const [flat, , last] = await boxes(page)
  assert.ok(flat.body.width > flat.body.height)
  assert.ok(flat.points.width > flat.body.width)
  assert.ok(last.body.y > flat.body.bottom)

  await set(page, { outliers: false })
  assert.equal((await boxes(page))[0].outliers, null)
}))

test('series stand side by side and a missing one leaves its place empty', () => withChart(still({ series: AB }), async (page) => {
  const all = await boxes(page)
  assert.equal(all.length, 5)
  assert.ok(all[1].body.x > all[0].body.right)
  assert.equal(await page.locator('.legend li').count(), 2)
  await set(page, { series: AB, colorBy: 'group' })
  const [a, b, two] = await page.$$eval('.body-shape', all => all.map(box => [box.getAttribute('stroke'), box.getAttribute('fill-opacity')]))
  assert.equal(a[0], b[0])
  assert.notEqual(a[1], b[1])
  assert.notEqual(a[0], two[0])
}))

test('the tooltip tells the numbers of the box under the mouse, also with the keyboard', () => withChart(still({ series: AB }), async (page) => {
  const plot = await page.locator('.plot').boundingBox()
  const { body } = (await boxes(page))[1]
  await page.mouse.move(plot.x + body.x + body.width / 2, plot.y + body.y)
  await page.waitForTimeout(250)
  assert.match(await page.textContent('.tip'), /One · B15 minMedian10 min – 20 minMiddle half5 min – 25 minWhiskers15 minMean3Values/)
  assert.equal(await page.locator('.box:not(.is-dimmed)').count(), 1)
  await page.mouse.move(0, 0)
  await page.focus('.plot')
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  assert.match(await page.textContent('[aria-live]'), /Three · A, .*Median/)
  await page.keyboard.press('ArrowLeft')
  assert.match(await page.textContent('[aria-live]'), /Two · B, .*No values/)
}))

test('a finger shows the numbers too', () => withChart({ ...still(), touch: true, width: 390, height: 800 }, async (page) => {
  const plot = await page.locator('.plot').boundingBox()
  await page.touchscreen.tap(plot.x + plot.width - 20, plot.y + 100)
  await page.waitForTimeout(200)
  assert.match(await page.textContent('.tip'), /Three/)
  // No line of the tooltip breaks in two.
  for (const { height } of await page.$$eval('.tip .row', rows => rows.map(row => row.getBoundingClientRect().toJSON()))) assert.ok(height < 24)
}))

test('no text is cut off or overlaps, also on a phone', () => withChart({ ...still(), width: 340, height: 740 }, async (page) => {
  for (const direction of ['vertical', 'horizontal']) {
    for (const data of [LONG, DATA, LONG.slice(0, 1), Array.from({ length: 30 }, (_, i) => ({ team: `WEEK ${i}`, a: [i * 1000, i * 900, i * 1200] }))]) {
      await set(page, { data, series: AB, direction })
      const problems = await page.evaluate(() => {
        const plot = document.querySelector('.plot').getBoundingClientRect()
        const texts = [...document.querySelectorAll('.plot text')].map(text => ({ text: text.textContent, box: text.getBoundingClientRect() }))
        const out = texts.filter(({ box }) => box.left < plot.left - 1 || box.right > plot.right + 1).map(({ text }) => `${text} sticks out`)
        texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
          const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
          const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
          if (wide > 0.5 && high > 4) out.push(`${a.text} on ${b.text}`)
        }))
        return out
      })
      assert.deepEqual(problems, [], `${direction}, ${data.length} rows`)
    }
  }
}))

test('the median comes first, then the box, then the whiskers and the outliers', () => withChart({ settings: { ...BASE, data: DATA.slice(0, 1), duration: 4 } }, async (page) => {
  const seen = await page.evaluate(async () => {
    const first = {}
    const begin = performance.now()
    while (performance.now() - begin < 5000) {
      await new Promise(requestAnimationFrame)
      const now = performance.now() - begin
      for (const name of ['median', 'body-shape', 'whiskers', 'outliers']) {
        const mark = document.querySelector(`.${name}`)
        if (mark?.getAttribute('d') && Number(mark.getAttribute('opacity') ?? 1) > 0) first[name] ??= now
      }
    }
    return first
  })
  assert.ok(seen.median < seen['body-shape'] && seen['body-shape'] < seen.whiskers && seen.whiskers < seen.outliers, JSON.stringify(seen))
}))

test('new numbers glide', () => withChart({ settings: { ...BASE, duration: 0 } }, async (page) => {
  const data = [{ team: 'One', a: [60, 70, 80, 90, 100, 0] }, ...DATA.slice(1)]
  const [before] = await boxes(page)
  await page.evaluate(value => remco.set(value), { ...BASE, duration: 0, data })
  await page.waitForTimeout(120)
  const [during] = await boxes(page)
  await page.waitForTimeout(900)
  const [after] = await boxes(page)
  assert.ok(during.median.y < before.median.y - 1 && during.median.y > after.median.y + 1)
}))

test('the shared options: target, bands, notes, background and loading', () => withChart(still({
  target: 60, targetLabel: 'Goal', bands: [{ from: 0, to: 40, label: 'Fine' }], notes: [{ at: 'One', text: 'A record' }], background: 'dots', gridLines: 'dashed',
}), async (page) => {
  assert.match(await page.textContent('.goal'), /Goal 60/)
  assert.equal(await page.locator('.band').count(), 1)
  assert.match(await page.textContent('.note'), /A record/)
  assert.equal(await page.locator('.background').count(), 1)
  await set(page, { loading: true })
  assert.equal(await page.locator('.loading').count(), 1)
  assert.equal(await page.locator('.box').count(), 0)
}))

test('odd data and changes while active give no errors', () => withChart({ settings: { ...BASE, series: AB } }, async (page) => {
  await page.waitForTimeout(400)
  await page.focus('.plot')
  await page.keyboard.press('End')
  const many = Array.from({ length: 120 }, (_, i) => ({ team: `Day ${i}`, a: [i * 1e12, i, -i * 1e11], b: [-i, 0] }))
  for (const change of [
    { data: DATA.slice(0, 1), series: AB }, { data: [] }, { data: many, series: AB, points: true }, { series: AB, mean: true, points: true, direction: 'horizontal' },
    { data: DATA.map(({ team }) => ({ team, a: [0, 0, 0], b: [0] })), series: AB, points: true, mean: true }, { data: DATA.map(({ team }) => ({ team })), series: AB },
    { data: [{ team: 'One', a: Array.from({ length: 20000 }, (_, i) => i % 977) }], points: true }, { data: [{ team: 'One', a: [5] }] },
    { data: [{ a: [null, 'x', 3] }, { team: null, a: 'none' }] }, { series: [] }, { series: AB, thickness: 8, radius: 0, target: 0 },
  ]) {
    await page.evaluate(value => remco.set(value), { ...BASE, ...change })
    for (const wait of [60, 250, 600]) {
      await page.waitForTimeout(wait)
      assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
    }
  }
  near((await boxes(page))[0].body.width, 8, 'thickness')
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(200)
}))
