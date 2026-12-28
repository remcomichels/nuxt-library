import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { cutLine, domainOf, dotAt, placeLabels, trendOf } from '../../library/scatter-chart/layout.ts'

const PLAIN = { size: undefined, sizeMax: undefined, group: undefined, name: 'name', labels: [], trend: false, xRange: undefined, yRange: undefined, format: undefined, xLabel: 'X', yLabel: 'Y', x: 'x', y: 'y' }
const DATA = [{ name: 'A', x: 10, y: 100 }, { name: 'B', x: 20, y: 300 }, { name: 'C', x: 40, y: 200 }]

// One page for the tests that only change settings.
let item
let page
before(async () => {
  item = await openItem('scatter-chart', { width: 760, height: 860 })
  page = item.page
  await page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
  await page.waitForFunction(() => document.querySelector('.is-done'))
})
after(() => item?.close())
beforeEach(async () => {
  await page.mouse.move(5, 5)
  await set({})
})

// `undefined` gets lost on the way to the page, so it's sent as a word.
async function set(settings) {
  const entries = Object.entries({ ...PLAIN, data: DATA, ...settings }).map(([key, value]) => value === undefined ? [key, 'none', true] : [key, value])
  await page.evaluate(list => remco.set(Object.fromEntries(list.map(([key, value, none]) => [key, none ? undefined : value]))), entries)
  await page.waitForTimeout(60)
  await page.waitForFunction(() => !document.querySelector('.is-travelling'))
}
const circles = () => page.$$eval('.dot', dots => dots.map(dot => ({
  x: +dot.getAttribute('cx'), y: +dot.getAttribute('cy'), r: +dot.getAttribute('r') - dot.getAttribute('stroke-width') / 2, fill: dot.getAttribute('fill'),
})).sort((a, b) => a.x - b.x))
const near = (a, b, margin = 0.1) => assert.ok(Math.abs(a - b) <= margin, `${a} is not ${b}`)
const clean = async () => {
  assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
  assert.deepEqual(item.errors, [])
}
const pointAt = async ({ x, y }) => {
  const plot = await page.locator('.plot').boundingBox()
  await page.mouse.move(plot.x + x, plot.y + y)
  await page.waitForTimeout(250)
}

test('maths: domain, trend, choosing a dot, cutting a line, labels', () => {
  assert.deepEqual(domainOf([]), [0, 1])
  assert.deepEqual(domainOf([50]), [25, 75])
  assert.deepEqual(domainOf([3, 8], [0, 5]), [0, 8])
  const [from, to] = trendOf([{ x: 0, y: 0.1 }, { x: 0.5, y: 0.35 }, { x: 1, y: 0.6 }])
  near(from, 0.1, 1e-9)
  near(to, 0.6, 1e-9)
  assert.equal(trendOf([{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }]), null)
  assert.equal(trendOf([]), null)

  const dots = [{ x: 100, y: 100, r: 30 }, { x: 110, y: 100, r: 5 }, { x: 200, y: 100, r: 5 }]
  assert.equal(dotAt(dots, 107, 100, 28), 1) // inside both: the small one is on top
  assert.equal(dotAt(dots, 85, 100, 28), 0)
  assert.equal(dotAt(dots, 175, 100, 28), 2)
  assert.equal(dotAt(dots, 300, 100, 28), null)

  assert.equal(cutLine(0, 0, 10, 5, 20, 30), null)
  assert.deepEqual(cutLine(0, 0, 100, 100, 20, 60), { x1: 20, y1: 20, x2: 60, y2: 60 })

  const crowd = Array.from({ length: 12 }, () => ({ x: 100, y: 100, r: 5 }))
  const placed = placeLabels(crowd.map((_, index) => ({ index, width: 50 })), crowd, { left: 0, right: 200, top: 0, bottom: 200 }, null)
  assert.ok(placed.length >= 2 && placed.length < 12)
})

test('the server HTML holds every dot, label and number', async () => {
  const html = await renderOnServer('scatter-chart')
  assert.equal(html.match(/<circle/g).length, 22)
  assert.match(html, /<td[^>]*>14\.1°<\/td>/)
  assert.match(html, />Old Marl<\/text>/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity|is-waiting/)
})

test('places match the numbers, and no axis has to start at zero', async () => {
  const [a, b, c] = await circles()
  near((b.x - a.x) / (c.x - a.x), 1 / 3, 0.001)
  near((c.y - a.y) / (b.y - a.y), 0.5, 0.001)
  const ticks = await page.$$eval('.remco-chart-axes text[text-anchor=middle]', texts => texts.map(text => [+text.textContent, +text.getAttribute('x')]))
  assert.equal(ticks[0][0], 10)
  for (const [value, x] of ticks) near(x, a.x + (value - 10) / 30 * (c.x - a.x))
  await clean()
})

test('the area follows the number, also with missing, zero and negative sizes', async () => {
  await set({ size: 'n', data: [{ x: 1, y: 1, n: 25 }, { x: 2, y: 2, n: 100 }, { x: 3, y: 3, n: null }, { x: 4, y: 4, n: -5 }, { x: 5, y: 5, n: 0 }] })
  const [quarter, full, ...rest] = await circles()
  near(full.r / quarter.r, 2, 0.01)
  for (const dot of rest) assert.ok(dot.r >= 0 && dot.r < quarter.r)
  await set({ size: 'n', sizeMax: 400, data: [{ x: 1, y: 1, n: 100 }] })
  near((await circles())[0].r, full.r / 2)
  await set({ size: 'n', data: [{ x: 1, y: 1, n: 0 }] })
  await clean()
})

test('three groups get a colour, the rest is Other, and a group keeps its colour', async () => {
  const data = ['a', 'b', 'c', 'd', 'e'].map((g, i) => ({ name: g, g, x: i, y: i }))
  await set({ group: 'g', data })
  const before = await circles()
  assert.equal(new Set(before.map(dot => dot.fill)).size, 4)
  assert.equal(before[3].fill, before[4].fill)
  assert.match(await page.textContent('.legend'), /a.*b.*c.*Other/s)
  await set({ group: 'g', data: data.slice(1, 3) })
  assert.deepEqual((await circles()).map(dot => dot.fill), [before[1].fill, before[2].fill])
})

test('the nearest dot is chosen, but not from far away', async () => {
  const [a, b] = await circles()
  await pointAt({ x: b.x + 15, y: b.y + 12 })
  assert.match(await page.textContent('.tip'), /B.*20.*X.*300.*Y/s)
  await pointAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  await page.waitForFunction(() => !document.querySelector('.tip'))
})

test('the chosen dot stays chosen when the data changes order, and is let go when it leaves', async () => {
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('[aria-live]'), /^A, X 10, Y 100/)
  await set({ data: [{ name: 'A', x: 50, y: 5 }, { name: 'C', x: 1, y: 2 }] })
  assert.match(await page.textContent('.tip'), /A.*50/s)
  await set({ data: DATA.slice(1) })
  await page.waitForFunction(() => !document.querySelector('.tip'))
  await clean()
})

test('dots travel by name, also when interrupted, and end in the right place', async () => {
  const xs = await page.evaluate(async (data) => {
    // The dots keep their element, so follow the one of A.
    const dot = [...document.querySelectorAll('.dot')].sort((a, b) => a.getAttribute('cx') - b.getAttribute('cx'))[0]
    const seen = [+dot.getAttribute('cx')]
    const frame = () => new Promise(requestAnimationFrame)
    const settings = remcoSettings => remco.set({ ...remcoSettings })
    const base = { size: undefined, sizeMax: undefined, group: undefined, trend: false, labels: [], yRange: undefined, format: undefined, x: 'x', y: 'y' }
    settings({ ...base, data: [...data].reverse().map(row => ({ ...row, x: 50 - row.x })) })
    for (let i = 0; i < 12; i++) { await frame(); seen.push(+dot.getAttribute('cx')) }
    settings({ ...base, data })
    for (let i = 0; i < 90; i++) { await frame(); seen.push(+dot.getAttribute('cx')) }
    await new Promise(resolve => setTimeout(resolve, 1000))
    seen.push(+dot.getAttribute('cx'))
    return seen
  }, DATA)
  assert.ok(Math.max(...xs) > xs[0] + 40, 'it moved')
  near(xs.at(-1), xs[0])
  const steps = xs.slice(1).map((x, i) => Math.abs(x - xs[i]))
  assert.ok(Math.max(...steps) < 250, `no jumps: ${Math.max(...steps)}`)
  await clean()
})

test('strange data: empty, one, equal, missing, negative, huge, tiny, long names', async () => {
  const cases = [
    [], [{ x: 5, y: 5 }], [{ x: 0, y: 0 }, { x: 0, y: 0 }], [{ x: null, y: 3 }, { x: 2 }, { x: 'no', y: 1 }],
    [{ x: -5, y: -900 }, { x: 5, y: 900 }], [{ x: 1e12, y: 3e15 }, { x: 4e12, y: 9e15 }], [{ x: 0.0001, y: 0.002 }, { x: 0.0004, y: 0.009 }],
    [{ name: 'A very long name '.repeat(12), x: 1, y: 1 }, { x: 2, y: 2 }],
  ]
  for (const data of cases) {
    await set({ data, trend: true, labels: [data[0]?.name ?? ''] })
    assert.equal((await circles()).length, data.filter(row => typeof row.x === 'number' && typeof row.y === 'number').length)
    await clean()
    const labels = await page.$$eval('.remco-chart-axes text', texts => texts.map(text => text.getAttribute('text-anchor') + text.textContent))
    assert.equal(new Set(labels).size, labels.length, `labels differ: ${labels}`)
    if (data.length > 0) {
      await page.focus('.plot')
      await page.keyboard.press('End')
      await clean()
      await page.keyboard.press('Escape')
    }
  }
})

test('the trend line follows least squares', async () => {
  await set({ trend: true })
  const line = await page.$eval('.trend', el => Object.fromEntries(['x1', 'y1', 'x2', 'y2'].map(key => [key, +el.getAttribute(key)])))
  const dots = await circles()
  // The defining property: what is left over adds up to zero, also when weighted by x.
  const rest = dots.map(dot => dot.y - (line.y1 + (dot.x - line.x1) / (line.x2 - line.x1) * (line.y2 - line.y1)))
  near(rest.reduce((sum, value) => sum + value, 0), 0, 0.2)
  near(rest.reduce((sum, value, i) => sum + value * (dots[i].x - dots[0].x), 0) / 100, 0, 1)
})

test('1,000 dots keep up while travelling', async () => {
  const many = seed => Array.from({ length: 1000 }, (_, i) => ({ name: `n${i}`, x: (i * 7919 + seed) % 1009, y: (i * 104729 + seed * 31) % 997 }))
  await set({ data: many(0) })
  assert.equal((await circles()).length, 1000)
  const median = await page.evaluate(async (data) => {
    remco.set({ x: 'x', y: 'y', name: 'name', data, size: undefined, group: undefined, trend: false, labels: [], yRange: undefined, format: undefined })
    const times = []
    let last = await new Promise(requestAnimationFrame)
    for (let i = 0; i < 40; i++) { const now = await new Promise(requestAnimationFrame); times.push(now - last); last = now }
    return times.sort((a, b) => a - b)[20]
  }, many(400))
  console.log(`1,000 dots: ${median.toFixed(1)} ms between frames`)
  assert.ok(median < 34, `${median} ms between frames`)
  await clean()
})

test('waits, lands by CSS, and labels stay inside and apart at 320px', async () => {
  const phone = await openItem('scatter-chart', { width: 320, height: 740, touch: true })
  try {
    assert.equal(await phone.page.$eval('.dot', dot => getComputedStyle(dot).opacity), '0')
    await phone.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await phone.page.waitForFunction(() => document.querySelector('.is-landing') && document.getAnimations().length > 20)
    await phone.page.waitForFunction(() => document.querySelector('.is-done'))
    assert.equal(await phone.page.$eval('.dot', dot => getComputedStyle(dot).opacity), '1')
    const boxes = await phone.page.$$eval('.plot text', texts => texts.map((text) => { const { left, right, top, bottom } = text.getBoundingClientRect(); return { text: text.textContent, left, right, top, bottom } }))
    boxes.forEach((a, i) => {
      assert.ok(a.left >= -1 && a.right <= 321, `${a.text} is cut off`)
      for (const b of boxes.slice(i + 1)) assert.ok(a.left >= b.right || b.left >= a.right || a.top + 2 >= b.bottom || b.top + 2 >= a.bottom, `${a.text} touches ${b.text}`)
    })
    assert.equal(await phone.page.evaluate(() => document.documentElement.scrollWidth), 320)
    await phone.page.evaluate(() => remco.show(false))
    await phone.page.waitForTimeout(200)
    assert.deepEqual(phone.errors, [])
  } finally {
    await phone.close()
  }
})

test('with reduced motion the dots are simply there, and new data jumps', async () => {
  const calm = await openItem('scatter-chart', { reducedMotion: true })
  try {
    assert.equal(await calm.page.$eval('.dot', dot => getComputedStyle(dot).opacity), '1')
    await calm.page.click('text=March')
    await calm.page.waitForTimeout(50)
    assert.equal(await calm.page.$('.is-travelling'), null)
    assert.deepEqual(calm.errors, [])
  } finally {
    await calm.close()
  }
})
