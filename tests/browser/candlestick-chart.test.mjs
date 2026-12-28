import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decimalsOf, joinCandles, priceLabels, replay, toCandle } from '../../library/candlestick-chart/candles.ts'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const ROWS = [
  { day: 'Mon', open: 100, high: 120, low: 90, close: 110, volume: 500 },
  { day: 'Tue', open: 110, high: 115, low: 100, close: 102, volume: 1000 },
  { day: 'Wed', open: null, high: null, low: null, close: null },
  { day: 'Thu', open: 102, high: 140, low: 102, close: 130, volume: 250 },
]
const many = count => Array.from({ length: count }, (_, i) => {
  const open = 50 + Math.sin(i / 9) * 20
  const close = 50 + Math.sin((i + 1) / 9) * 20 + (i % 3 - 1) * 2
  return { day: `Day ${i + 1}`, open, close, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, volume: 100 + i }
})

/** The size of every separate shape in a path: [left, top, width, height]. */
const shapesOf = (page, selector) => page.evaluate(selector => (document.querySelector(selector)?.getAttribute('d') ?? '').split(/(?=M)/).filter(Boolean).map((d) => {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  document.querySelector('.plot svg').append(path)
  const { x, y, width, height } = path.getBBox()
  path.remove()
  return [x, y, width, height]
}), selector)

async function withChart(settings, options, run) {
  const item = await openItem('candlestick-chart', { settings: { duration: 0, ...settings }, reducedMotion: true, ...options })
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await item.page.waitForTimeout(100)
    await run(item.page)
    assert.doesNotMatch(await item.page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

test('the maths: joining, replaying and labels', () => {
  const [joined, rest] = joinCandles(ROWS.map(toCandle), 3)
  assert.deepEqual(joined, { from: 0, to: 2, open: 100, high: 120, low: 90, close: 102, volume: 1500 })
  assert.deepEqual([rest.from, rest.to, rest.close], [3, 3, 130])
  assert.equal(toCandle({ open: 5, high: 4, low: 6, close: 8 }, 0).high, 8)
  assert.equal(toCandle({ open: 5, high: 4, low: 6, close: 8 }, 0).low, 5)

  const candle = { open: 10, high: 16, low: 8, close: 14 } // travels 2 down, 8 up, 2 down
  assert.deepEqual(replay(candle, 0), { open: 10, high: 10, low: 10, close: 10 })
  assert.deepEqual(replay(candle, 0.5), { open: 10, high: 12, low: 8, close: 12 })
  assert.deepEqual(replay(candle, 1), candle)

  assert.deepEqual(priceLabels([10200, 10250, 10300]), ['10,200', '10,250', '10,300'])
  assert.deepEqual(priceLabels([2.5, 5, 7.5]), ['2.5', '5.0', '7.5'])
  assert.deepEqual(priceLabels([1.2e9, 1.25e9]), ['1.2B', '1.25B'])
  assert.equal(decimalsOf([12, 15], 1), 0)
  assert.equal(decimalsOf([12.5, 15], 1), 2)
  assert.equal(decimalsOf([0.00012, 0.00034], 0.00005), 5)
})

test('the server HTML holds the candles and their numbers', async () => {
  const html = await renderOnServer('candlestick-chart')
  assert.match(html, /class="candles rising"[^>]* d="M/)
  assert.match(html, /class="candles falling"[^>]* d="M/)
  assert.equal(html.match(/<th[^>]*scope="row"/g).length, 52)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('bodies, wicks and volume match the numbers, and rising is hollow', () => withChart({ data: ROWS }, {}, async (page) => {
  const rising = await shapesOf(page, '.rising')
  const falling = await shapesOf(page, '.falling')
  // Monday: upper wick, lower wick, body, hole. Thursday: no lower wick. Tuesday: no hole.
  assert.equal(rising.length, 7)
  assert.equal(falling.length, 3)
  const [upper, lower, body, hole] = rising
  const perEuro = (lower[1] + lower[3] - upper[1]) / 30
  assert.ok(Math.abs(body[3] - 10 * perEuro) <= 1.5)
  assert.ok(Math.abs(upper[3] - 10 * perEuro) <= 1.5)
  assert.ok(hole[2] < body[2] && hole[3] < body[3])
  assert.ok(Math.abs(falling[2][3] - 8 * perEuro) <= 1.5)
  assert.ok([...rising, ...falling].flat().every(value => Number.isInteger(Math.round(value * 1000) / 1000)), 'whole pixels')
  // Not from zero: the prices fill the plot.
  assert.ok(upper[1] < await page.evaluate(() => document.querySelector('.volume').getBBox().y))
  assert.ok(50 * perEuro > 150)

  const volume = await shapesOf(page, '.volume')
  assert.equal(volume.length, 3)
  assert.ok(Math.abs(volume[0][3] / volume[1][3] - 0.5) < 0.03)
  assert.ok(Math.max(...[...rising, ...falling].map(([, y, , height]) => y + height)) < Math.min(...volume.map(([, y]) => y)), 'its own space')
  assert.equal(await page.textContent('.last text'), '130')
  assert.ok(Math.abs(Number(await page.getAttribute('.last line', 'y1')) - rising[5][1]) <= 1)

  await page.evaluate(data => remco.set({ data, hollow: 'falling', volume: false, lastPrice: false, duration: 0 }), ROWS)
  await page.waitForTimeout(100)
  assert.equal((await shapesOf(page, '.rising')).length, 5)
  assert.equal((await shapesOf(page, '.falling')).length, 4)
  assert.equal(await page.locator('.volume, .last').count(), 0)
}))

test('the tooltip shows the candle under the mouse, also an empty one', () => withChart({ data: ROWS, format: undefined }, {}, async (page) => {
  const box = await page.locator('.plot').boundingBox()
  const right = Number(await page.getAttribute('.baseline', 'x2'))
  const at = async (i) => {
    await page.mouse.move(box.x + (i + 0.5) * right / 4, box.y + 100)
    await page.waitForTimeout(50)
    return page.textContent('.tip')
  }
  assert.match(await at(0), /Mon.*\+10%.*Rising.*100.*Open.*120.*High.*90.*Low.*110.*Close.*500.*Volume/s)
  assert.match(await at(1), /Tue.*−7\.27%.*Falling/s)
  assert.match(await at(2), /Wed.*No price/s)
}))

test('250 candles: joined when there is no room, and never touching', () => withChart({ data: many(250) }, { width: 320, touch: true }, async (page) => {
  const bars = await shapesOf(page, '.volume')
  assert.ok(bars.length < 60 && bars.length > 20)
  for (let i = 1; i < bars.length; i++) assert.ok(bars[i][0] - bars[i - 1][0] - bars[i - 1][2] >= 2, `gap ${i}`)
  await page.focus('.plot')
  await page.keyboard.press('Home')
  assert.match(await page.textContent('.tip'), /Day 1 – Day \d/)
  assert.equal(await page.locator('tbody tr').count(), 250)

  // No label sticks out or touches its neighbour.
  const labels = await page.evaluate(() => [...document.querySelectorAll('.remco-chart-axes text')].filter(text => text.textContent).map(text => text.getBoundingClientRect()).map(({ left, right }) => [left, right]))
  assert.ok(labels.length >= 2)
  labels.forEach(([left, right], i) => assert.ok(left >= 0 && right <= 320 && (i === 0 || left > labels[i - 1][1] + 4)))
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForFunction(() => document.querySelector('.volume').getAttribute('d').split('M').length === 251)
  await page.evaluate(data => remco.set({ data, merge: false, duration: 0 }), many(1000))
  await page.waitForFunction(() => document.querySelector('.volume').getAttribute('d').split('M').length === 1001)
}))

test('strange data gives no errors', () => withChart({ data: [] }, { width: 320 }, async (page) => {
  const flat = value => ({ day: 'A very long name for just one single day of trading', open: value, high: value, low: value, close: value, volume: 0 })
  for (const data of [
    [flat(100)], [flat(0), flat(0)], [flat(-5), { day: 'B', open: -9, high: -2, low: -12, close: -3, volume: -4 }],
    [{ day: 'A', open: null, high: null, low: null, close: null }], [{}], [flat(9.1e12), flat(9.4e12)], [flat(0.0000012), flat(0.0000019)], ROWS, [],
  ]) {
    await page.evaluate(data => remco.set({ data, duration: 0 }), data)
    await page.waitForTimeout(60)
    assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/, JSON.stringify(data))
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.plot svg text')].every((text) => {
      const { left, right } = text.getBoundingClientRect()
      return left >= -1 && right <= 321
    })), `text fits: ${JSON.stringify(data)}`)
  }
}))

test('replays from left to right, then new data glides while a candle is active', async () => {
  const item = await openItem('candlestick-chart', { settings: { data: ROWS, duration: 1.5 } })
  const { page, errors } = item
  try {
    assert.equal(await page.getAttribute('.rising', 'd'), '')
    await page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await page.waitForFunction(() => document.querySelector('.rising').getAttribute('d'))
    assert.notEqual(await page.textContent('.last text'), '130')
    await page.waitForFunction(() => document.querySelector('.last text').textContent === '130')
    await page.waitForTimeout(600)
    await page.focus('.plot')
    await page.keyboard.press('End')
    const before = await page.getAttribute('.rising', 'd')
    // Halfway the glide a formatted price must not get a long tail of decimals.
    await page.evaluate(() => remco.set({ duration: 1.5, data: [{ day: 'Mon', open: 100, high: 220, low: 90, close: 210, volume: 5 }, { day: 'Tue', open: 210, high: 215, low: 200, close: 214, volume: 9 }] }))
    await page.waitForTimeout(200)
    assert.match(await page.textContent('.last text'), /^\d{3}$/)
    await page.waitForTimeout(900)
    assert.equal(await page.textContent('.last text'), '214')
    assert.notEqual(await page.getAttribute('.rising', 'd'), before)
    await page.evaluate(() => remco.show(false))
    await page.waitForTimeout(100)
    assert.deepEqual(errors, [])
  } finally {
    await item.close()
  }
})

test('with reduced motion the candles are simply there', () => withChart({ data: ROWS, duration: 3 }, {}, async (page) => {
  assert.equal((await shapesOf(page, '.volume')).length, 3)
  assert.equal(await page.textContent('.last text'), '130')
}))

test('the cross shows the day and the price on the axes, without the column and the values', () => withChart({ data: ROWS, cursor: 'cross' }, {}, async (page) => {
  const box = await page.locator('.plot').boundingBox()
  const right = Number(await page.getAttribute('.baseline', 'x2'))
  // The middle of Monday's body runs from 100 to 110.
  const body = (await shapesOf(page, '.rising'))[2]
  await page.mouse.move(box.x + right / 8 + 20, box.y + body[1] + body[3] / 2)
  await page.waitForTimeout(400)
  const cross = await page.evaluate(() => {
    const get = (selector, name) => Number(document.querySelector(selector).getAttribute(name))
    return { x: get('.cross .upright', 'x1'), y: get('.cross .level', 'y1'), price: Number(document.querySelector('.cross .price text').textContent), day: document.querySelector('.hover .name').textContent }
  })
  assert.ok(Math.abs(cross.x - right / 8) < 0.5, 'on the candle')
  assert.ok(Math.abs(cross.y - body[1] - body[3] / 2) < 0.5, 'at the mouse')
  assert.ok(Math.abs(cross.price - 105) <= 1, String(cross.price))
  assert.equal(cross.day, 'Mon')
  assert.equal(await page.locator('.band, .tip').count(), 0)
  // In the strip below it is the volume: the bottom is 0.
  await page.mouse.move(box.x + right / 8, box.y + 285)
  await page.waitForTimeout(400)
  assert.ok(Number(await page.textContent('.cross .price text')) < 40)
}))

test('with the cross the values come after holding, and follow while you drag', () => withChart({ data: ROWS, cursor: 'cross', hold: 0.8 }, {}, async (page) => {
  const box = await page.locator('.plot').boundingBox()
  const right = Number(await page.getAttribute('.baseline', 'x2'))
  const go = i => page.mouse.move(box.x + (i + 0.5) * right / 4, box.y + 100, { steps: 3 })
  await go(0)
  await page.mouse.down()
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.tip').count(), 0, 'too short')
  assert.equal(await page.locator('.cross .waiting').count(), 1, 'shows that it waits')
  await page.mouse.up()
  await page.waitForTimeout(800)
  assert.equal(await page.locator('.tip').count(), 0, 'let go too early')

  await page.mouse.down()
  await page.waitForFunction(() => /Mon/.test(document.querySelector('.tip')?.textContent), null, { timeout: 2000 })
  assert.equal(await page.locator('.cross .waiting').count(), 0)
  await go(1)
  await page.waitForFunction(() => /Tue/.test(document.querySelector('.tip')?.textContent), null, { timeout: 1000 })
  await page.mouse.move(box.x + 0.9 * right, box.y - 60) // outside, still holding
  await page.waitForFunction(() => /Thu/.test(document.querySelector('.tip')?.textContent), null, { timeout: 1000 })
  await page.mouse.up()
  await page.waitForFunction(() => !document.querySelector('.tip'), null, { timeout: 1000 })

  // A keyboard can't hold, so it gets the values at once.
  await page.focus('.plot')
  await page.keyboard.press('Home')
  assert.match(await page.textContent('.tip'), /Mon/)
}))
