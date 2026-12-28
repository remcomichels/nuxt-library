import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const series = [{ key: 'a', type: 'bar' }, { key: 'b', type: 'bar' }, { key: 'c', type: 'line' }]
const data = [{ day: 'x', a: 50, b: 100, c: 75 }, { day: 'y', a: -50, b: 0, c: null }, { day: 'z', a: 25, b: null, c: 10 }]
const base = { data, x: 'day', series, target: 80, targetLabel: 'Goal', duration: 0 }

async function withChart(settings, run, options) {
  const item = await openItem('composed-chart', { settings, ...options })
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
/** Every bar as { left, right, from, to }, the target and zero in pixels, and how many pixels 1 is. */
const read = page => page.evaluate(() => {
  const number = (selector, name) => Number(document.querySelector(selector)?.getAttribute(name))
  return {
    bars: [...document.querySelectorAll('.bars')].map(path => (path.getAttribute('d') ?? '').split('M').slice(1).map((bar) => {
      const n = bar.match(/-?[\d.]+/g).map(Number)
      return { left: n[0], from: n[1], to: n[4], right: n[10] }
    })),
    zero: number('.base', 'y1'), target: number('.target line', 'y1'),
    left: number('.base', 'x1'), right: number('.base', 'x2'),
    dots: [...document.querySelectorAll('.line circle')].map(dot => ({ x: Number(dot.getAttribute('cx')), y: Number(dot.getAttribute('cy')), r: Number(dot.getAttribute('r')) })),
  }
})
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 0.1, `${message ?? ''} ${a} ≈ ${b}`)

test('the server HTML holds the whole chart', async () => {
  const html = await renderOnServer('composed-chart')
  assert.match(html, /class="bars"[^>]* d="M/)
  assert.match(html, /Oven limit/)
  assert.match(html, /<td[^>]*>420<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined|clipPath/)
})

test('bars, points and target share one scale, and everything has its place', () => withChart(base, async (page) => {
  const { bars: [a, b], zero, target, dots, left, right } = await read(page)
  const one = (zero - target) / 80
  near(zero - a[0].to, 50 * one)
  near(zero - b[0].to, 100 * one)
  near(zero - a[1].to, -50 * one, 'below zero')
  near(zero - dots[0].y, 75 * one)
  assert.ok([...a, ...b].every(bar => Math.abs(bar.from - zero) < 0.01 && bar.right - bar.left <= 24.1))
  assert.equal(b.length, 1, 'zero and null have no bar')
  assert.equal(dots.length, 2, 'null has no point')
  near(b[0].left - a[0].right, 2, 'space between bars')
  const slot = (right - left) / 3
  near((a[0].left + b[0].right) / 2, left + slot / 2, 'the group is in the middle')
  near(dots[0].x, left + slot / 2)
  near(dots[1].x, left + slot * 2.5)
  // Bars first in the document, so the line lies on top.
  assert.ok(await page.evaluate(() => !!(document.querySelector('.bars').compareDocumentPosition(document.querySelector('.line')) & Node.DOCUMENT_POSITION_FOLLOWING)))
  assert.match(await page.textContent('.target'), /Goal.*80/)

  const box = await page.locator('.plot').boundingBox()
  await page.mouse.move(box.x + left + slot * 1.9, box.y + 60)
  assert.match(await page.textContent('.tip'), /y.*−50.*a.*0.*b.*–.*c/s)
}))

test('the bars grow before the line crosses them', () => withChart({ ...base, duration: 3 }, async (page) => {
  await page.waitForFunction(() => document.querySelector('.bars').getAttribute('d'))
  assert.ok((await read(page)).dots.every(dot => dot.r === 0))
  await page.waitForFunction(() => !document.querySelector('clipPath'))
  assert.ok((await read(page)).dots.every(dot => dot.r === 4))
}))

test('odd data never breaks it', () => withChart(base, async (page) => {
  const many = Array.from({ length: 240 }, (_, i) => ({ day: `Day ${i + 1}`, a: i, b: 240 - i, c: 100 }))
  const long = 'A remarkably long name that nobody can fit below a bar'
  const cases = {
    'one row': { data: [data[0]] },
    'zeros': { data: data.map(({ day }) => ({ day, a: 0, b: 0, c: 0 })), target: 0 },
    'only null': { data: data.map(({ day }) => ({ day, a: null, b: null, c: null })) },
    'huge': { data: [{ day: long, a: 1.25e12, b: 9e11, c: 4e11 }, { day: long, a: 1, b: 2, c: 3 }], target: 1_234_567_890_123, targetLabel: long },
    'many': { data: many },
    'no series': { series: [] },
    'area with gaps': { series: [{ key: 'c', type: 'area' }], target: undefined },
    'empty': { data: [] },
  }
  await page.setViewportSize({ width: 320, height: 800 })
  for (const [name, change] of Object.entries(cases)) {
    await page.focus('.plot').catch(() => {})
    await page.keyboard.press('End')
    await page.evaluate(settings => remco.set(settings), { ...base, ...change })
    await page.waitForTimeout(850)
    assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/, name)
    const sticksOut = await page.evaluate(() => [...document.querySelectorAll('.plot text')].filter((text) => {
      const box = text.getBoundingClientRect()
      return box.left < -1 || box.right > 321
    }).map(text => text.textContent))
    assert.deepEqual(sticksOut, [], name)
    const overlaps = await page.evaluate(() => [...document.querySelectorAll('.remco-chart-axes text[text-anchor=middle]:not(.is-covered)')].map(text => text.getBoundingClientRect()).some((box, i, all) => i > 0 && box.left < all[i - 1].right))
    assert.ok(!overlaps, name)
    if (name === 'huge') assert.match(await page.textContent('.legend'), /remarkably long/)
    if (name === 'many') {
      const { bars: [a, b] } = await read(page)
      assert.ok(a.slice(1).every((bar, i) => bar.left > (b[i]?.right ?? 0) - 0.02), 'bars stay apart')
    }
  }
}))

test('new data glides, with every value staying at its own mark', () => withChart(base, async (page) => {
  const before = await read(page)
  await page.evaluate(settings => remco.set(settings), { ...base, data: [{ ...data[0], a: 100 }, ...data.slice(1), { day: 'new', a: 40, b: 40, c: 40 }] })
  await page.waitForTimeout(60)
  const during = await read(page)
  near(during.bars[1][0].to, before.bars[1][0].to, 'the bar that did not change')
  await page.waitForTimeout(900)
  const after = await read(page)
  near(after.bars[0][0].to, after.bars[1][0].to)
  assert.ok(during.bars[0][0].to > after.bars[0][0].to + 2, 'still moving')
}))

test('the legend copies the shape of each mark; reduced motion and unmount', () => withChart(undefined, async (page) => {
  assert.equal(await page.locator('clipPath').count(), 0)
  assert.deepEqual(await page.locator('.swatch').evaluateAll(all => all.map(swatch => swatch.classList.contains('is-line'))), [false, true, false])
  assert.match(await page.locator('.swatch').nth(2).evaluate(swatch => getComputedStyle(swatch).backgroundImage), /linear-gradient/)
  await page.hover('.legend li:nth-child(2)')
  assert.equal(await page.locator('.is-dimmed').count(), 4) // bars, target, and the area with its edge
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(100)
}, { reducedMotion: true }))
