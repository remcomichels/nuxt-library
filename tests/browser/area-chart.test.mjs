import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// The plot runs from y 10 to 34 above the bottom of the default 320 pixels.
const [TOP, BOTTOM] = [10, 286]
const yOf = (value, max) => BOTTOM - value / max * (BOTTOM - TOP)

async function withChart(options, run) {
  const item = await openItem('area-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page, item.errors)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const set = async (page, settings, wait = 60) => {
  await page.evaluate(next => remco.set(next), settings)
  await page.waitForTimeout(wait)
}
const paths = (page, selector) => page.$$eval(selector, all => all.map(path => path.getAttribute('d')))
/** The points a path goes through, without the handles of its curves. */
const through = d => [...d.matchAll(/([MLC])([^MLCZ]*)/g)].map(([, , text]) => text.trim().split(/[ ,]/).slice(-2).map(Number))
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.03, `${message ?? ''} ${actual} is not ${expected}`)
const rows = list => list.map(([a, b, c], i) => ({ time: `P${i}`, tide: a, wind: b, sun: c }))

test('the server HTML holds the whole chart and the totals', async () => {
  const html = await renderOnServer('area-chart')
  assert.equal(html.match(/<path class="area"[^>]*d="M/g).length, 3)
  assert.match(html, /<th[^>]*>Total<\/th>/)
  assert.match(html, /<td[^>]*>14\.8 MW<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined|uncover/)
})

test('heights match the numbers in every kind of stack', () => withChart({ reducedMotion: true }, async (page) => {
  const data = rows([[10, 20, 30], [40, 20, 20], [10, 10, 60]])
  const heights = async () => (await paths(page, '.line')).map(d => through(d).map(([, y]) => y))
  const check = async (expected, max) => (await heights()).forEach((ys, s) => ys.forEach((y, i) => near(y, yOf(expected[s][i], max), `series ${s}, point ${i}:`)))
  await set(page, { data })
  await check([[10, 40, 10], [30, 60, 20], [60, 80, 80]], 80)
  await set(page, { data, stack: 'none' })
  await check([[10, 40, 10], [20, 20, 10], [30, 20, 60]], 60)
  await set(page, { data, stack: 'percent' })
  await check([[100 / 6, 50, 12.5], [50, 75, 25], [100, 100, 100]], 100)
  assert.deepEqual(await page.$$eval('.remco-chart-axes text[text-anchor=end]', all => all.map(text => text.textContent)), ['0%', '25%', '50%', '75%', '100%'])
}))

test('stacked areas share one edge, also halfway a change, and the gap is cut out', () => withChart({}, async (page) => {
  await page.waitForFunction(() => !document.querySelector('.uncover'))
  const pieces = d => d.match(/[CLHV][^CLHVMZ]*/g)
  for (const curve of ['smooth', 'straight', 'step']) {
    await set(page, { curve, data: rows([[1, 5, 2], [9, 3, 4], [2, 8, 1], [6, 6, 3]]) }, 150)
    const [lines, cuts, masks] = await page.evaluate(() => [
      [...document.querySelectorAll('.line')].map(path => path.getAttribute('d')),
      [...document.querySelectorAll('mask path')].map(path => path.getAttribute('d')),
      [...document.querySelectorAll('.area')].map(path => path.getAttribute('mask')),
    ])
    assert.equal(cuts.length, 2)
    cuts.forEach((cut, i) => assert.deepEqual(pieces(cut), pieces(lines[i]), curve))
    assert.deepEqual(masks.map(Boolean), [false, true, true])
  }
  await set(page, { gap: 4 })
  assert.equal(await page.getAttribute('mask path', 'stroke-width'), '10') // 4 above and below a line of 2
}))

test('a stacked area without values leaves no sliver', () => withChart({ reducedMotion: true }, async (page) => {
  await set(page, { data: rows([[1, 5, 2], [9, 0, 4], [2, null, 1], [3, 6, 3]]) })
  const [tide, wind] = await paths(page, '.line')
  assert.equal(tide.match(/C[^C]*/g)[1], wind.match(/C[^C]*/g)[1])
}))

test('the tooltip lists what you see from top to bottom, with the total', () => withChart({ reducedMotion: true }, async (page) => {
  const read = async () => (await page.locator('.tip').innerText()).replace(/\s+/g, ' ')
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  assert.equal(await read(), '00:00 0.0 MW Sun 2.5 MW Wind 3.4 MW Tide 5.8 MW Total')
  assert.equal(await page.locator('.dot').count(), 2) // no sun at midnight, so no dot
  await set(page, { stack: 'percent' })
  assert.match(await read(), /0% · 0\.0 MW Sun 42% · 2\.5 MW Wind 58% · 3\.4 MW Tide/)
  await set(page, { stack: 'none' })
  assert.equal(await read(), '00:00 3.4 MW Tide 2.5 MW Wind 0.0 MW Sun')
}))

test('missing, negative, huge, single and no values', () => withChart({ reducedMotion: true, width: 320 }, async (page) => {
  const clean = async (name) => {
    assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/, name)
    const [left, right] = await page.$$eval('.remco-chart-axes text', all => [Math.min(...all.map(text => text.getBoundingClientRect().left)), Math.max(...all.map(text => text.getBoundingClientRect().right))])
    assert.ok(left >= -0.5 && right <= 320.5, `${name}: labels from ${left} to ${right}`)
  }
  for (const stack of ['stacked', 'percent', 'none']) {
    const cases = {
      empty: [],
      one: rows([[3, 4, 2]]),
      zeros: rows([[0, 0, 0], [0, 0, 0]]),
      missing: rows([[1, null, 2], [null, null, null], [4, 2, null], [3, 1, 1]]),
      negative: rows([[5, -4, 2], [6, -8, 1], [2, -3, 3]]),
      huge: rows([[3e12, 4e12, 1], [5e12, 1e12, 2]]),
      long: rows([[1, 2, 3], [2, 3, 4], [3, 4, 5]]).map((row, i) => ({ ...row, time: `A very long name for a moment, number ${i}` })),
      many: rows(Array.from({ length: 240 }, (_, i) => [i % 7, i % 11, i % 5])),
    }
    for (const [name, data] of Object.entries(cases)) {
      await set(page, { stack, data })
      await clean(`${stack} ${name}`)
      if (name === 'one') assert.equal(await page.locator('.dot').count(), 3)
      if (name === 'missing') assert.equal((await paths(page, '.line'))[0].match(/M/g).length, 1) // the lone first point is a dot
      if (name === 'negative' && stack === 'stacked') {
        // Below zero the pile grows down: 5 + 2 above it, 4 below it. The axis runs from -10 to 10.
        const ys = (await paths(page, '.line')).map(d => through(d)[0][1])
        ;[5, -4, 7].forEach((value, s) => near(ys[s], yOf(value + 10, 20), `negative ${s}:`))
      }
    }
  }
}))

test('rises from the left, and settles on the right numbers', () => withChart({ settings: { duration: 1.5 } }, async (page) => {
  await page.waitForFunction(() => Number(document.querySelector('.uncover')?.getAttribute('width')) > 200)
  const ys = through((await paths(page, '.line'))[0]).map(([, y]) => y)
  assert.ok(ys[0] < BOTTOM - 5, 'the left has risen')
  assert.equal(ys.at(-1), BOTTOM, 'the right is still flat')
  await page.waitForFunction(() => !document.querySelector('.uncover'))
  near(through((await paths(page, '.line'))[0])[0][1], yOf(2.8 + 1.6 * Math.cos(2.4 / 12.4 * Math.PI * 2), 15))
}))

test('survives a different length while active, other series and unmounting', () => withChart({}, async (page) => {
  await page.waitForFunction(() => !document.querySelector('.uncover'))
  await page.focus('.plot')
  await page.keyboard.press('End')
  await set(page, { data: rows([[1, 2, 3], [4, null, 6]]) })
  await page.waitForFunction(() => !document.querySelector('.tip')) // it fades out
  await set(page, { stack: 'percent' })
  await set(page, { series: [{ key: 'tide' }] })
  assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined/)
  await set(page, { duration: 2 })
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(200)
}))

const hoverFrames = async (page) => {
  const box = await page.locator('.plot').boundingBox()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2)
  await page.waitForTimeout(700)
  await page.evaluate(() => {
    window.frames = []
    const read = () => {
      const dot = document.querySelector('.hover .dot')
      const line = document.querySelector('.line')
      const at = new DOMPoint(Number(dot.getAttribute('cx')), Number(dot.getAttribute('cy')))
      window.frames.push({ x: at.x, tip: document.querySelector('.tip').getBoundingClientRect().left, onLine: line.isPointInStroke(at) })
      if (window.frames.length < 70) requestAnimationFrame(read)
    }
    requestAnimationFrame(read)
  })
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height / 2)
  await page.waitForFunction(() => window.frames.length >= 70)
  return page.evaluate(() => window.frames)
}
const settled = { data: Array.from({ length: 9 }, (_, i) => ({ x: `M${i}`, a: [3, 8, 2, 9, 4, 7, 1, 6, 5][i] })), x: 'x', series: [{ key: 'a' }], duration: 0 }

test('the crosshair, dot and tooltip glide to the next point, with the dot on the line', () => withChart({ settings: settled }, async (page) => {
  const frames = await hoverFrames(page)
  const [first, last] = [frames[0], frames.at(-1)]
  for (const key of ['x', 'tip']) {
    const between = frames.filter(frame => frame[key] > first[key] + 1 && frame[key] < last[key] - 1)
    assert.ok(between.length >= 5, `${key}: ${between.length} frames on the way`)
    const steps = frames.slice(1).map((frame, i) => Math.abs(frame[key] - frames[i][key]))
    assert.ok(Math.max(...steps) < (last[key] - first[key]) / 2, `${key} jumps ${Math.max(...steps)}`)
  }
  assert.ok(frames.every(frame => frame.onLine))
  const free = await page.evaluate(() => {
    const name = document.querySelector('.hover .name').getBoundingClientRect()
    return [...document.querySelectorAll('.remco-chart-axes text[text-anchor=middle]:not(.is-covered)')].map(text => text.getBoundingClientRect()).every(box => box.right <= name.left || box.left >= name.right)
  })
  assert.ok(free, 'the name on the axis covers no other label')
}))

test('with reduced motion the hover jumps to the next point', () => withChart({ settings: settled, reducedMotion: true }, async (page) => {
  const xs = new Set((await hoverFrames(page)).map(frame => frame.x))
  assert.ok(xs.size <= 2, [...xs].join())
}))

test('between two points the marker follows the mouse, and rests on a point when the mouse does', () => withChart({ settings: settled }, async (page) => {
  const box = await page.locator('.plot').boundingBox()
  const cx = () => page.evaluate(() => Number(document.querySelector('.hover .dot').getAttribute('cx')))
  const points = through((await paths(page, '.line'))[0]).map(([x]) => x)
  const goal = points[3] + (points[4] - points[3]) * 0.4
  // Small moves on the spot, like a hand does.
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(box.x + goal + i % 2, box.y + 100)
    await page.waitForTimeout(40)
  }
  const moving = await cx()
  assert.ok(moving > points[3] + 5 && moving < goal + 1, `${moving} between ${points[3]} and ${goal}`)
  await page.waitForTimeout(1200)
  near(await cx(), points[3])
}))
