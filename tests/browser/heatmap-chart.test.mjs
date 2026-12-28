import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const small = {
  data: [
    { x: 'A', y: 'one', value: 0 }, { x: 'B', y: 'one', value: 50 }, { x: 'C', y: 'one', value: 100 },
    { x: 'A', y: 'two', value: null }, { x: 'B', y: 'two', value: 25 },
  ],
  columns: null, rows: null, min: null, max: null, missing: 'No data',
}
const year = {
  ...small, min: 0, max: 20, height: 140,
  data: Array.from({ length: 371 }, (_, i) => ({ x: `W${Math.floor(i / 7) + 1}`, y: `D${i % 7 + 1}`, value: i % 21 })),
}

async function withChart(options, run) {
  const item = await openItem('heatmap-chart', options)
  // Without this, a crashed page only shows up as a long wait.
  const crashed = new Promise((_, reject) => { item.page.on('crash', () => reject(new Error('the browser page crashed'))) })
  try {
    await Promise.race([crashed, (async () => {
      await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
      await run(item.page)
    })()])
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const settled = page => page.waitForSelector('.is-done')
const cells = page => page.$$eval('.cell', all => all.map((cell) => {
  const { x, y, width, height } = cell.getBoundingClientRect()
  return { x, y, width, height, fill: getComputedStyle(cell).fill, missing: cell.classList.contains('is-missing') }
}))
const lightness = fill => Number(fill.match(/oklab\(([\d.]+)/)[1])
const set = async (page, settings) => {
  await page.evaluate(next => remco.set(next), settings)
  await page.waitForTimeout(850)
}

test('the server HTML holds every cell and its numbers', async () => {
  const html = await renderOnServer('heatmap-chart')
  assert.equal(html.match(/<rect/g).length, 7 * 15)
  assert.match(html, /<td[^>]*>Closed<\/td>/)
  assert.match(html, /class="is-done"/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('waits as dots, opens in a wave and never crashes the browser', () => withChart({ settings: { ...small, duration: 3 } }, async (page) => {
  await page.waitForSelector('.is-entering')
  await page.waitForTimeout(900)
  const [topLeft, , topRight, , bottom] = await cells(page)
  assert.ok(topLeft.width > topRight.width && bottom.width > topRight.width)
  // Chrome 159 crashes when `fill` itself is animated with currentcolor in it.
  const animated = await page.evaluate(() => document.getAnimations().flatMap(animation => animation.transitionProperty ?? animation.effect.getKeyframes().flatMap(Object.keys)))
  assert.ok(animated.includes('transform') && !animated.includes('fill'))
  await settled(page)
  // From a value to missing and back also moves between those colours.
  await set(page, { ...small, data: small.data.map(cell => ({ ...cell, value: cell.value === null ? 80 : null })) })
  await set(page, small)
  assert.equal((await cells(page)).length, 6)
}))

test('places, gaps, colours and missing cells match the data', () => withChart({ settings: small }, async (page) => {
  await settled(page)
  const [a, b, c, none, low, absent] = await cells(page)
  assert.ok(Math.abs(b.x - a.x - a.width - 2) < 0.05 && Math.abs(low.y - b.y - b.height - 2) < 0.05)
  assert.ok(lightness(a.fill) < lightness(low.fill) && lightness(low.fill) < lightness(b.fill) && lightness(b.fill) < lightness(c.fill))
  assert.ok(none.missing && absent.missing && none.width <= 5 && !a.missing)
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  assert.match(await page.textContent('.tip'), /one, B.*50/s)
  await page.mouse.move(none.x + 2, none.y + 2)
  assert.match(await page.textContent('.tip'), /two, A.*No data/s)
  await set(page, { ...small, columns: ['C', 'A'], rows: ['two', 'one'], radius: 0 })
  assert.match(await page.textContent('thead'), /^CA$/)
  assert.deepEqual(await page.$$eval('tbody tr', rows => rows.map(row => row.textContent)), ['twoNo dataNo data', 'one1000'])
  assert.equal(await page.getAttribute('.cell:not(.is-missing)', 'rx'), '0')
}))

test('the arrow keys move over the grid and are read aloud', () => withChart({ settings: small }, async (page) => {
  await settled(page)
  const press = async (key, expected) => {
    await page.keyboard.press(key)
    await page.waitForFunction(text => document.querySelector('[aria-live]').textContent.startsWith(text), expected, { timeout: 2000 })
  }
  await page.focus('.plot')
  await press('ArrowRight', 'one, A')
  await press('ArrowUp', 'one, A')
  await press('ArrowRight', 'one, B')
  await press('ArrowDown', 'two, B, 25')
  await press('ArrowDown', 'two, B')
  await press('ArrowRight', 'two, C')
  await press('ArrowRight', 'two, C')
  await press('ArrowUp', 'one, C')
  await press('ArrowRight', 'one, C')
  await press('ArrowDown', 'two, C')
  await press('Home', 'one, A')
  // After the mouse, the first key continues from there and is read aloud too.
  const [, b] = await cells(page)
  await page.mouse.move(b.x + 5, b.y + 5)
  await press('ArrowDown', 'two, B')
}))

test('a middle gives two colours, equally strong on both sides', () => withChart({ settings: { ...small, middle: 0, data: [-10, -5, 0, 5, 20].map((value, i) => ({ x: i, y: 'row', value })) } }, async (page) => {
  await settled(page)
  const strengths = await page.$$eval('.cell', all => all.map(cell => [cell.style.getPropertyValue('--strength'), cell.classList.contains('is-below')]))
  assert.deepEqual(strengths, [['50%', true], ['25%', true], ['0%', false], ['25%', false], ['100%', false]])
  const [red, green, blue] = (await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d')
    context.fillStyle = getComputedStyle(document.querySelectorAll('.cell')[2]).fill
    context.fillRect(0, 0, 1, 1)
    return [...context.getImageData(0, 0, 1, 1).data]
  }))
  assert.ok(Math.max(red, green, blue) - Math.min(red, green, blue) <= 2, 'the middle is neutral')
  assert.match(await page.textContent('.numbers'), /−10\s*0\s*20/)
}))

test('numbers only show when they all fit', () => withChart({ settings: { ...small, values: true } }, async (page) => {
  await settled(page)
  assert.deepEqual(await page.$$eval('.number', all => all.map(text => text.textContent)), ['0', '50', '100', '', '25', ''])
  await set(page, { ...year, values: true })
  assert.equal(await page.locator('.number').count(), 0)
}))

test('a year fits on a small phone', () => withChart({ settings: year, width: 320, height: 640, touch: true }, async (page) => {
  await settled(page)
  const all = await cells(page)
  assert.equal(all.length, 371)
  assert.ok(all.every(cell => cell.width > 2.5 && cell.x >= 0 && cell.x + cell.width <= 320))
  const last = all.at(-1)
  await page.touchscreen.tap(last.x + 1, last.y + 5)
  assert.match(await page.textContent('.tip'), /D7, W53/)
  const labels = await page.$$eval('.remco-chart-axes text', texts => texts.map(text => text.getBoundingClientRect()).map(({ left, right, top }) => ({ left, right, top })))
  for (const [i, label] of labels.entries()) {
    assert.ok(label.left >= 0 && label.right <= 320)
    const next = labels[i + 1]
    if (next?.top === label.top) assert.ok(next.left > label.right)
  }
}))

test('odd data never shows NaN', () => withChart({ settings: small }, async (page) => {
  await settled(page)
  await page.focus('.plot')
  await page.keyboard.press('End')
  const row = values => values.map((value, i) => ({ x: `A very long name for a column ${i}`, y: 'A very long name for a row', value }))
  const cases = [
    [], row([0, 0, 0]), row([7]), row([null, null]), row([-3, -90]), row([1e15, 2, -4e12]),
    Array.from({ length: 600 }, (_, i) => ({ x: i % 3, y: `r${Math.floor(i / 3)}`, value: i })),
  ]
  for (const data of cases) {
    for (const middle of [undefined, 0]) {
      await page.evaluate(next => remco.set(next), { ...small, data, middle })
      await page.waitForTimeout(60)
      assert.doesNotMatch(await page.innerHTML('.remco-heatmap-chart'), /NaN|undefined|Infinity|="-\d[^"]*" height/)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    }
  }
  await page.evaluate(next => remco.set(next), { ...small, min: 5, max: 5 })
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(100)
}))

test('with reduced motion the cells are simply there', () => withChart({ settings: small, reducedMotion: true }, async (page) => {
  assert.equal(await page.locator('.is-done').count(), 1)
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
}))
