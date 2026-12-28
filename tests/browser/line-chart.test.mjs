// What is specific to the line chart. The parts all charts share are in chart-frame.test.mjs.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const SERIES = [{ key: 'a', label: 'Alpha' }, { key: 'b', label: 'Beta' }]
const rows = (...values) => values.map(([a, b], i) => ({ month: `M${i + 1}`, a, b }))
let item
let page

/** Fresh settings on the settled chart, without entrance. */
async function set(settings) {
  await page.evaluate((next) => remco.set({ duration: 0, reference: undefined, ...next }), settings)
  await page.waitForTimeout(850) // the glide
  assert.doesNotMatch(await page.innerHTML('main'), /NaN|undefined|Infinity/)
}
const texts = selector => page.locator(selector).allTextContents()
const numbers = (selector, name) => page.locator(selector).evaluateAll((all, key) => all.map(one => Number(one.getAttribute(key))), name)
const boxes = selector => page.locator(selector).evaluateAll(all => all.map((one) => {
  const { left, right, top, bottom } = one.getBoundingClientRect()
  return { left, right, top, bottom }
}))
async function pointAt(x, y) {
  const box = await page.locator('.plot').boundingBox()
  await page.mouse.move(box.x + x, box.y + y)
  await page.waitForTimeout(250)
}

before(async () => {
  item = await openItem('line-chart', { width: 760, settings: { duration: 0 } })
  page = item.page
  await page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
})
after(() => item.close())

test('the server HTML has the names, the reference line and no unfinished numbers', async () => {
  const html = await renderOnServer('line-chart')
  assert.match(html, /<text[^>]*>Mountains<\/text>/)
  assert.match(html, /class="reference"/)
  assert.match(html, /Goal.*2,500/s)
  assert.doesNotMatch(html, /NaN|undefined|Infinity|visibility/)
})

test('the ends of the lines match the numbers', async () => {
  await set({ data: rows([0, 50], [100, 25]), series: SERIES, curve: 'straight' })
  // From 10 (100) to 320 - 34 (0).
  assert.deepEqual(await numbers('.end', 'cy'), [10, 217])
  assert.match(await page.locator('.line').first().getAttribute('d'), /,286L.*,10$/)
})

test('the numbers on the left only skip zero when asked', async () => {
  const data = rows([1002, 1004], [1006, 1009])
  await set({ data, series: SERIES })
  assert.equal((await texts('.remco-chart-axes text'))[0], '0')
  await set({ data, series: SERIES, zero: false })
  assert.equal((await texts('.remco-chart-axes text'))[0], '1,002')
  // Large numbers, small steps: every label is still a different one.
  await set({ data: rows([5000001, 5000002], [5000003, 5000004]), series: SERIES, zero: false })
  const ticks = (await texts('.remco-chart-axes text')).filter(text => !text.startsWith('M'))
  assert.equal(new Set(ticks).size, ticks.length)
  assert.equal(ticks[0], '5,000,001')
})

test('negative values get a stronger line at zero', async () => {
  await set({ data: rows([-50, 20], [50, -20]), series: SERIES })
  assert.deepEqual(await numbers('.baseline', 'y1'), [148])
})

test('names at the end never overlap or fall off, and the legend takes over when it is narrow', async () => {
  const series = ['a', 'b', 'c', 'd'].map(key => ({ key, label: `Region ${key}` }))
  await set({ data: [{ month: 'M1', a: 1, b: 9, c: 5, d: 7 }, { month: 'M2', a: 0, b: 0, c: 0.1, d: 10 }], series })
  const labels = (await boxes('.end-label text')).sort((a, b) => a.top - b.top)
  const plot = (await boxes('.plot'))[0]
  assert.equal(labels.length, 4)
  labels.forEach((label, i) => {
    assert.ok(label.right <= plot.right + 1 && label.bottom <= plot.bottom)
    if (i > 0) assert.ok(label.top >= labels[i - 1].bottom - 1)
  })
  assert.equal(await page.isVisible('.legend'), false)
  await page.setViewportSize({ width: 360, height: 800 })
  await page.waitForFunction(() => !document.querySelector('.end-label'))
  assert.equal(await page.isVisible('.legend'), true)
  await page.setViewportSize({ width: 760, height: 900 })
  await page.waitForSelector('.end-label')
  await set({ data: rows([1, 2], [3, 4]), series: SERIES, endLabels: false })
  assert.equal(await page.locator('.end-label').count(), 0)
  assert.equal(await page.isVisible('.legend'), true)
})

test('labels below stay inside the chart and apart, also when they are long', async () => {
  for (const width of [320, 760]) {
    await page.setViewportSize({ width, height: 900 })
    for (const count of [1, 2, 5, 12]) {
      const data = Array.from({ length: count }, (_, i) => ({ month: `A very long name for number ${i + 1}`, a: i }))
      await set({ data, series: [SERIES[0]] })
      const plot = (await boxes('.plot'))[0]
      const labels = await boxes('.remco-chart-axes text[text-anchor="middle"]')
      assert.ok(labels.length > 0)
      labels.forEach((label, i) => {
        assert.ok(label.left >= plot.left - 1 && label.right <= plot.right + 1, `${count} at ${width}`)
        if (i > 0) assert.ok(label.left > labels[i - 1].right, `${count} at ${width}`)
      })
    }
  }
  await page.setViewportSize({ width: 760, height: 900 })
})

test('the reference line has its name and number, and makes the scale fit', async () => {
  await set({ data: rows([1, 2], [3, 4]), series: SERIES, reference: { value: 10, label: 'Target' } })
  assert.deepEqual(await numbers('.reference', 'y1'), [10])
  assert.match((await texts('.reference-label'))[0], /Target\s+10/)
  const [label] = await boxes('.reference-label')
  const [plot] = await boxes('.plot')
  assert.ok(label.top >= plot.top)
})

test('missing values: a gap in the line, a dot for a lonely value', async () => {
  await set({ data: rows([1, null], [2, null], [null, null], [4, null], [null, null], [6, null], [7, null]), series: SERIES })
  assert.equal(await page.locator('.line').count(), 2)
  assert.equal(await page.locator('.series .dot.appears').count(), 1)
  assert.deepEqual(await texts('.end-label text'), ['Alpha'])
  await pointAt(80, 100)
  assert.match(await page.textContent('.tip'), /Beta/)
  assert.match(await page.textContent('.tip'), /–/)
})

test('dots at every value, until they are too close together', async () => {
  await set({ data: rows([1, 2], [3, 4], [5, 6]), series: SERIES, dots: true })
  assert.equal(await page.locator('.series .dot.is-in').count(), 6)
  await set({ data: Array.from({ length: 240 }, (_, i) => ({ month: `Day ${i + 1}`, a: 50 + Math.sin(i / 9) * 40, b: i / 3 })), series: SERIES, dots: true })
  assert.equal(await page.locator('.series .dot.appears').count(), 0)
})

test('the line under the pointer stands out, and so does the one whose name you point at', async () => {
  await set({ data: rows([100, 0], [100, 0], [100, 0]), series: SERIES })
  const dimmed = () => page.locator('.series').evaluateAll(all => all.map(one => one.classList.contains('is-dimmed')))
  await pointAt(300, 15)
  assert.deepEqual(await dimmed(), [false, true])
  await pointAt(300, 150)
  assert.deepEqual(await dimmed(), [false, false])
  const [, beta] = await boxes('.end-label text')
  const [plot] = await boxes('.plot')
  await pointAt((beta.left + beta.right) / 2 - plot.left, (beta.top + beta.bottom) / 2 - plot.top)
  assert.deepEqual(await dimmed(), [true, false])
  assert.match(await page.textContent('.tip'), /M3/)
  await page.mouse.move(5, 5)
  await page.waitForFunction(() => !document.querySelector('.is-dimmed'))
})

test('empty, one row, all zeros, huge numbers, other lengths while pointing at it', async () => {
  await set({ data: [], series: SERIES })
  await set({ data: rows([5, 3]), series: SERIES })
  assert.equal(await page.locator('.series .dot.end').count(), 2)
  await set({ data: rows([0, 0], [0, 0]), series: SERIES })
  assert.deepEqual(await numbers('.end', 'cy'), [286, 286])
  await set({ data: rows([4.2e12, -8e11], [9.9e12, 3], [1, 2]), series: SERIES })
  await pointAt(560, 100)
  await set({ data: rows([1, 2]), series: SERIES })
  assert.equal(await page.locator('.tip').count(), 0)
  await set({ data: rows([1, 2], [2, 3]), series: [] })
  assert.deepEqual(item.errors, [])
})

test('the dot travels along the drawn part of the line, then the names appear', async () => {
  await page.evaluate(() => remco.set({ duration: 3 }))
  await page.waitForSelector('.pen')
  await page.waitForTimeout(900)
  const [distance, dash] = await page.evaluate(() => {
    const pen = document.querySelector('.pen .dot').getBoundingClientRect()
    const line = document.querySelector('.line')
    const at = line.getPointAtLength(line.getTotalLength() * parseFloat(line.getAttribute('stroke-dasharray')))
    const svg = document.querySelector('.plot svg').getBoundingClientRect()
    return [Math.hypot(pen.x + pen.width / 2 - svg.x - at.x, pen.y + pen.height / 2 - svg.y - at.y), parseFloat(line.getAttribute('stroke-dasharray'))]
  })
  assert.ok(dash > 0 && dash < 1)
  assert.ok(distance < 1.5, `${distance} px away`)
  assert.equal(await page.locator('.end-label.is-in').count(), 0)
  await page.waitForFunction(() => !document.querySelector('.pen') && document.querySelectorAll('.end-label.is-in').length === 2)
})

const reset = { forecast: 0, brush: false, select: false }
const plotBox = () => page.locator('.plot').boundingBox()

test('missing values: a gap, a line across it or dots across it', async () => {
  const data = rows([0, 1], [null, 2], [null, 3], [100, 4])
  await set({ data, series: SERIES, dots: true, endLabels: false })
  assert.equal(await page.locator('.bridge').count(), 0)
  await set({ data, series: SERIES, missing: 'dashed' })
  assert.equal(await page.locator('.bridge.is-in').count(), 1)
  await set({ data, series: SERIES, missing: 'connect' })
  assert.equal(await page.locator('.bridge').count(), 0)
  assert.equal(await page.locator('.line').count(), 2)
})

test('a second scale on the right', async () => {
  await set({ data: rows([0, 5000], [100, 10000]), series: [SERIES[0], { ...SERIES[1], axis: 'right' }], curve: 'straight' })
  const labels = await texts('.remco-chart-axes text')
  assert.ok(labels.includes('100') && labels.includes('10K'), labels.join())
  // Both end at the top of their own scale.
  assert.deepEqual(await numbers('.end', 'cy'), [10, 10])
})

test('forecast: the last points are dashed and say so', async () => {
  await set({ data: rows([1, 2], [2, 3], [3, 4], [4, 5]), series: SERIES, forecast: 1 })
  assert.equal(await page.locator('.line.is-forecast').count(), 2)
  const { width } = await plotBox()
  await pointAt(width - 90, 100)
  assert.match(await page.locator('.tip .title').textContent(), /M4 · Forecast/)
  await page.mouse.move(2, 2)
})

test('trend, values, notes and bands are drawn, and unknown names are skipped', async () => {
  await set({
    data: rows([10, 5], [20, 6], [30, 7]), series: SERIES, trend: true, values: true,
    notes: [{ at: 'M2', series: 'b', text: 'Here' }, { at: 'Nope', text: 'Not here' }],
    bands: [{ from: 5, to: 15, label: 'Normal' }, { axis: 'x', from: 'M2', pattern: true }, { axis: 'x', from: 'Nope' }],
  })
  assert.equal(await page.locator('.trend').count(), 2)
  assert.ok((await texts('.front .value')).includes('30'))
  assert.deepEqual(await texts('.note text'), ['Here'])
  assert.equal(await page.locator('.band').count(), 2)
})

test('select: dragging compares two points, Escape and clicking elsewhere stop it', async () => {
  await set({ data: rows([100, 5], [120, 6], [150, 7]), series: SERIES, select: true, endLabels: false })
  const box = await plotBox()
  const drag = async () => {
    await page.mouse.move(box.x + box.width - 14, box.y + 100)
    await page.mouse.down()
    await page.mouse.move(box.x + 50, box.y + 100, { steps: 5 })
    await page.mouse.up()
    await page.waitForTimeout(200)
  }
  await drag()
  assert.equal(await page.locator('.tip .title').textContent(), 'M1 – M3')
  assert.match(await page.locator('.tip .row').first().textContent(), /\+50 \(\+50%\)/)
  await page.mouse.move(2, 2)
  await page.waitForTimeout(250)
  assert.equal(await page.locator('.range').count(), 1, 'stays, so you can read it')
  await page.mouse.click(2, 2)
  assert.equal(await page.locator('.range').count(), 0)
  await page.locator('.plot').focus()
  for (const key of ['Home', 'Shift+ArrowRight', 'Shift+ArrowRight']) await page.keyboard.press(key)
  assert.match(await page.locator('[aria-live]').textContent(), /M1 – M3, Alpha \+50/)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.range').count(), 0)
})

test('brush: dragging and the arrow keys zoom in, a double click shows everything', async () => {
  const data = rows(...Array.from({ length: 11 }, (_, i) => [i, 5]))
  await set({ data, series: SERIES, brush: true })
  const names = async () => (await texts('.remco-chart-axes text')).filter(text => text.startsWith('M'))
  assert.equal((await names())[0], 'M1')
  const handle = await page.locator('.handle').first().boundingBox()
  const strip = await page.locator('.strip').boundingBox()
  await page.mouse.move(handle.x + 12, handle.y + 20)
  await page.mouse.down()
  await page.mouse.move(handle.x + 12 + strip.width / 2, handle.y + 20, { steps: 5 })
  await page.mouse.up()
  assert.equal((await names())[0], 'M6')
  await page.locator('.handle').last().focus()
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.locator('.handle').last().getAttribute('aria-valuetext'), 'M10')
  await page.locator('.strip').dblclick()
  assert.equal((await names())[0], 'M1')
})

test('loading: a placeholder without old numbers, then the chart', async () => {
  const data = rows([1, 2], [3, 4])
  await set({ data, series: SERIES, loading: true })
  assert.equal(await page.locator('.loading').count(), 1)
  assert.equal(await page.locator('.series').count(), 0)
  assert.equal(await page.locator('.plot').getAttribute('aria-busy'), 'true')
  await set({ data, series: SERIES, ...reset })
  assert.equal(await page.locator('.loading').count(), 0)
  assert.equal(await page.locator('.series').count(), 2)
  assert.deepEqual(item.errors, [])
})

test('leaving in the middle of the entrance gives no errors', async () => {
  await page.evaluate(() => remco.set({ duration: 2 }))
  await page.waitForSelector('.pen')
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(200)
  assert.deepEqual(item.errors, [])
})

test('with reduced motion everything is there at once', async () => {
  const still = await openItem('line-chart', { width: 760, reducedMotion: true })
  try {
    assert.equal(await still.page.locator('.pen').count(), 0)
    assert.equal(await still.page.locator('.end-label.is-in').count(), 2)
    assert.deepEqual(still.errors, [])
  } finally {
    await still.close()
  }
})

test('the lines are bright at rest, and calm down around the part under the mouse', async () => {
  const { page, errors, close } = await openItem('line-chart', { settings: {
    data: [1, 5, 2, 6].map((a, i) => ({ x: `M${i}`, a, b: 9 - a })), x: 'x', series: [{ key: 'a' }, { key: 'b' }], duration: 0,
  } })
  try {
    const opacity = selector => page.$$eval(selector, all => all.map(one => Number(getComputedStyle(one).opacity)))
    assert.deepEqual([await opacity('.series'), await opacity('.series .line')], [[1, 1], [1, 1]])
    await page.focus('.plot')
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(500)
    assert.deepEqual([await opacity('.series'), await opacity('.series .line'), await opacity('.hover .bright')], [[1, 1], [0.5, 0.5], [1, 1]])
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})
