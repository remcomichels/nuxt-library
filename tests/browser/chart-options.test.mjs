// The options that charts share, in every chart that has them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem } from '../../scripts/browser.mjs'

async function withItem(name, run) {
  const item = await openItem(name, { width: 800, settings: { duration: 0 } })
  const { page } = item
  await page.evaluate(() => document.querySelector('main').scrollIntoView())
  const set = async (settings) => {
    await page.evaluate(next => window.remco.set({ duration: 0, ...next }), settings)
    await page.waitForTimeout(850)
  }
  const count = selector => page.locator(selector).count()
  const drag = async (from, to) => {
    const box = await page.locator('.plot').boundingBox()
    await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1])
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 5 })
    await page.mouse.up()
    await page.waitForTimeout(150)
  }
  try {
    await run({ page, set, count, drag })
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const ROWS = [10, 30, 20, 40, 35, 50].map((a, i) => ({ m: `M${i + 1}`, a, b: a / 2, open: a, close: a + 5, high: a + 8, low: a - 4 }))
const common = { data: ROWS, x: 'm', background: 'dots', gridLines: 'faded', bands: [{ from: 10, to: 30, label: 'Normal' }, { axis: 'x', from: 'M2', to: 'M3', pattern: true }], notes: [{ at: 'M4', series: 'a', text: 'Here' }], trend: true }
const nothingNew = async ({ count }) => {
  for (const part of ['.behind .background', '.behind .band', '.front .trend', '.front .note', '.front .range', '.brush', '.loading', '.front .goal']) assert.equal(await count(part), 0, part)
}
const loads = async ({ set, count, page }, settings) => {
  await set({ ...settings, loading: true })
  assert.equal(await count('.loading'), 1)
  assert.equal(await page.locator('.plot').getAttribute('aria-busy'), 'true')
  await set(settings)
  assert.equal(await count('.loading'), 0)
}

test('bar', () => withItem('bar-chart', async (chart) => {
  const { page, set, count, drag } = chart
  await nothingNew(chart)
  const settings = { ...common, series: [{ key: 'a', color: '#f00' }], target: 45, targetLabel: 'Goal', forecast: 2, fill: 'dither', stack: false }
  await set(settings)
  for (const [part, times] of [['.background', 1], ['.band', 2], ['.trend', 1], ['.note', 1], ['.goal', 1]]) assert.equal(await count(part), times, part)
  // A band over names covers their whole places, from the start of M2 to the end of M3.
  const wide = await page.locator('.band rect').nth(1).evaluate(rect => Number(rect.getAttribute('width')))
  const plot = await page.locator('.background').evaluate(rect => Number(rect.getAttribute('width')))
  assert.ok(Math.abs(wide - plot / 3) < 0.5, `${wide} of ${plot}`)
  const fills = await page.$$eval('.bar', all => all.map(bar => bar.getAttribute('fill')))
  assert.equal(new Set(fills).size, 2)
  assert.notEqual(fills[3], fills[4])
  await set({ ...settings, select: true })
  await drag([0.15, 0.5], [0.95, 0.5])
  assert.match(await page.locator('.tip').innerText(), /M1 – M6[\s\S]*\+40 \(\+400%\)/)
  await set({ ...settings, select: true, direction: 'horizontal' })
  assert.equal(await count('.goal'), 1)
  assert.equal(await count('.note'), 0)
  await drag([0.5, 0.05], [0.5, 0.8])
  assert.match(await page.locator('.tip').innerText(), /M1 – M6/)
  await loads(chart, settings)
}))

test('composed', () => withItem('composed-chart', async (chart) => {
  const { page, set, count, drag } = chart
  await nothingNew(chart)
  const settings = { ...common, target: undefined, series: [{ key: 'a', type: 'bar' }, { key: 'b', type: 'line' }], values: true, forecast: 1 }
  await set(settings)
  for (const [part, times] of [['.background', 1], ['.band', 2], ['.trend', 2], ['.note', 1]]) assert.equal(await count(part), times, part)
  assert.ok(await count('.front .value') >= 6)
  assert.equal(await count('.is-forecast'), 2)
  await set({ ...settings, values: false, series: [{ key: 'a', type: 'bar' }, { key: 'b', type: 'line', axis: 'right' }], target: 45, select: true, brush: true })
  // 50 and 25 both end at the top of their own scale.
  const top = await page.locator('.background').evaluate(rect => Number(rect.getAttribute('y')))
  const last = await page.locator('.line circle').last().evaluate(circle => Number(circle.getAttribute('cy')))
  assert.ok(Math.abs(last - top) < 1, `${last} is not ${top}`)
  assert.equal(await count('.goal'), 1)
  await drag([0.9, 0.5], [0.15, 0.5])
  assert.match(await page.locator('.tip').innerText(), /M1 – M6/)
  await page.locator('.handle').first().focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(100)
  assert.equal(await page.locator('table tbody tr').count(), 5)
  await loads(chart, settings)
}))

test('candlestick', () => withItem('candlestick-chart', async (chart) => {
  const { page, set, count, drag } = chart
  await nothingNew(chart)
  const settings = { ...common, brush: true, select: true }
  await set(settings)
  for (const [part, times] of [['.background', 1], ['.band', 2], ['.trend', 1], ['.note', 1], ['.brush', 1]]) assert.equal(await count(part), times, part)
  await drag([0.05, 0.4], [0.88, 0.4])
  // From the first price of M1 to the last of M6: 10 to 55.
  assert.match(await page.locator('.tip').innerText(), /M1 – M6[\s\S]*\+450%/)
  await page.locator('.handle').last().focus()
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(100)
  assert.equal(await page.locator('table tbody tr').count(), 5)
  await loads(chart, settings)
}))

test('profit and loss', () => withItem('profit-loss-chart', async (chart) => {
  const { page, set, count, drag } = chart
  await nothingNew(chart)
  const settings = { ...common, y: 'a', base: 25, values: true, forecast: 2, select: true, brush: true }
  await set(settings)
  for (const [part, times] of [['.background', 1], ['.band', 2], ['.trend', 1], ['.note', 1], ['.brush', 1], ['.is-forecast', 2], ['.peak text', 0]]) assert.equal(await count(part), times, part)
  assert.ok(await count('.front .value') >= 4)
  await drag([0.98, 0.5], [0.05, 0.5])
  assert.match(await page.locator('.tip').innerText(), /M1 – M6[\s\S]*\+€?40 \(\+400%\)/)
  await loads(chart, settings)
}))

test('scatter', () => withItem('scatter-chart', async (chart) => {
  const { set, count, page } = chart
  await nothingNew(chart)
  const settings = { ...common, x: 'a', y: 'b', name: 'm', labels: [], bands: [{ from: 10, to: 15 }, { axis: 'x', from: 20, to: 30 }], trend: false, group: undefined, size: undefined }
  await set(settings)
  for (const [part, times] of [['.background', 1], ['.band', 2], ['.note', 1]]) assert.equal(await count(part), times, part)
  const [dot, note] = await Promise.all(['.dot >> nth=4', '.note circle'].map(selector => page.locator(selector).evaluate(circle => Number(circle.getAttribute('cx')))))
  assert.ok(Number.isFinite(dot) && Number.isFinite(note))
  assert.ok((await page.$$eval('.dot', all => all.map(circle => Number(circle.getAttribute('cx'))))).some(x => Math.abs(x - note) < 0.1))
  await loads(chart, settings)
}))

test('live line', () => withItem('live-line-chart', async (chart) => {
  const { set, count, page } = chart
  await nothingNew(chart)
  await set({ background: 'squares', gridLines: 'faded' })
  assert.equal(await count('.background'), 1)
  await set({ loading: true })
  assert.equal(await count('.loading'), 1)
  await set({})
  await page.waitForFunction(() => document.querySelector('path.line')?.getAttribute('d')?.length > 20)
}))

for (const name of ['pie', 'ring', 'radar', 'gauge', 'sunburst', 'funnel', 'heatmap', 'sankey', 'choropleth']) {
  test(`${name}: loading`, () => withItem(`${name}-chart`, async (chart) => {
    await nothingNew(chart)
    await loads(chart, {})
  }))
}

test('the text of a target never lies on the bars or boxes', async () => {
  for (const [name, target, shapes] of [['bar-chart', 40, '.bar'], ['waterfall-chart', 450, '.bar'], ['box-plot-chart', 25, '.body-shape, .whiskers']]) {
    const item = await openItem(name, { width: 340, settings: { duration: 0, target } })
    try {
      for (const direction of ['vertical', 'horizontal']) {
        await item.page.evaluate(next => window.remco.set(next), { duration: 0, target, direction })
        await item.page.waitForTimeout(1200)
        const covered = await item.page.evaluate((selector) => {
          const text = document.querySelector('.goal text').getBoundingClientRect()
          const all = [...document.querySelectorAll(selector)].filter(shape => shape.getAttribute('d')).map(shape => shape.getBoundingClientRect())
          if (all.length === 0) return 'nothing drawn'
          return all.filter(box => box.left < text.right && box.right > text.left && box.top < text.bottom - 2 && box.bottom > text.top + 2).length
        }, shapes)
        assert.match(await item.page.textContent('.goal text'), new RegExp(`${target}`))
        assert.equal(covered, 0, `${name} ${direction}`)
      }
      assert.deepEqual(item.errors, [])
    } finally {
      await item.close()
    }
  }
})
