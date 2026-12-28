import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// Items import their helpers without `.ts`, which Node doesn't know by itself.
const hooks = registerHooks({ resolve: (path, context, next) => next(path.endsWith('_shared/chart') ? `${path}.ts` : path, context) })
const { areaPath, curvePath, fitCircle, hourOf, perDot, pickNames, boxAround, sectorBox, spansOf, wedge } = await import('../../library/radial-chart/radial.ts')
hooks.deregister()

const SHAPES = ['bars', 'dots', 'line', 'area', 'rings']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const YEAR = MONTHS.map((name, i) => ({ name, a: 10 + i * 5, b: 30 - i, before: 20 + i * 2 }))
const COLD = MONTHS.map((name, i) => ({ name, a: [-12, -10, -5, 0, 5, 9, 12, 11, 6, 1, -6, -10][i] }))
const HOURS = Array.from({ length: 24 }, (_, i) => ({ name: `${String(i).padStart(2, '0')}:00`, a: 5 + (i * 7) % 20, b: 8 }))
const A = [{ key: 'a', label: 'Apples' }]
const AB = [...A, { key: 'b', label: 'Pears' }]
const BASE = { data: YEAR, x: 'name', series: A, label: 'Fruit', shape: 'bars', sweep: 360, turn: 0, clock: false, stack: false, compare: false, now: '', center: '', caption: '', values: false, format: undefined }

async function withChart(options, run) {
  const item = await openItem('radial-chart', { width: 800, reducedMotion: true, ...options, settings: { ...BASE, ...options.settings } })
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await item.page.waitForTimeout(80)
    await run(item.page, item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const set = async (page, settings, wait = 80) => {
  await page.evaluate(value => remco.set({ format: undefined, ...value }), { ...BASE, ...settings })
  await page.waitForTimeout(wait)
}
/** Moves the mouse to a place around the middle of the circle: an angle in turns, a distance as part of the radius. */
async function pointAt(page, turn, part = 0.8) {
  const { x, y, cx, cy, r } = await page.evaluate(() => {
    const box = document.querySelector('.plot').getBoundingClientRect()
    const { e: cx, f: cy } = document.querySelector('.round').transform.baseVal[0].matrix
    const r = Math.max(...[...document.querySelectorAll('.ring, .track')].map(ring => ring.getBBox().width / 2))
    return { x: box.x, y: box.y, cx, cy, r }
  })
  const angle = (turn - 0.25) * Math.PI * 2
  await page.mouse.move(x + cx + Math.cos(angle) * r * part, y + cy + Math.sin(angle) * r * part)
  await page.waitForTimeout(60)
}
const texts = (page, selector) => page.$$eval(selector, all => all.map(one => one.textContent.trim()))
/** Everything that is wrong with the texts: outside the chart, or on top of each other. */
const textProblems = page => page.evaluate(() => {
  const plot = document.querySelector('.plot').getBoundingClientRect()
  const all = [...document.querySelectorAll('.plot text')].filter(text => text.textContent.trim() && getComputedStyle(text).opacity > 0.1).map(text => ({ text: text.textContent.trim(), turned: text.hasAttribute('transform'), box: text.getBoundingClientRect() }))
  const problems = []
  for (const { text, box } of all) if (box.left < plot.left - 1 || box.right > plot.right + 1 || box.top < plot.top - 2 || box.bottom > plot.bottom + 2) problems.push(`${text} is outside`)
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    // The box around a turned text is much larger than the text.
    if (!a.turned && !b.turned && a.box.left < b.box.right - 1 && a.box.right > b.box.left + 1 && a.box.top < b.box.bottom - 3 && a.box.bottom > b.box.top + 3) problems.push(`${a.text} touches ${b.text}`)
  }))
  return problems
})
const broken = page => page.evaluate(() => [...document.querySelectorAll('.plot *')].flatMap(node => [...node.attributes].filter(({ value }) => /NaN|Infinity|undefined/.test(value)).map(({ name, value }) => `${node.tagName} ${name}=${value}`)))

test('bars and lines around the circle', () => {
  assert.match(wedge(0, 0, 50, 100, 0, 0.1, 2, { outerStart: 4, outerEnd: 4 }), /^M.*Z$/)
  assert.equal(wedge(0, 0, 50, 50, 0, 0.1), '')
  assert.equal(wedge(0, 0, 50, 100, 0.2, 0.2), '')
  assert.doesNotMatch(wedge(0, 0, 0, 100, 0, 0.01, 6, { outerStart: 4 }), /NaN/)
  const points = [10, 20, 30, 20].map((radius, i) => ({ turn: i / 4, radius, base: 5 }))
  assert.match(curvePath(0, 0, points, true), /Z$/)
  assert.doesNotMatch(curvePath(0, 0, points, false), /Z/)
  // A gap opens the line, but the part across the start stays in one piece.
  const gap = points.map((point, i) => i === 1 ? { ...point, radius: Number.NaN } : point)
  assert.equal(curvePath(0, 0, gap, true).match(/M/g).length, 1)
  assert.equal(curvePath(0, 0, gap, false).match(/M/g).length, 2)
  assert.equal(areaPath(0, 0, points, true).match(/Z/g).length, 2)
})

test('hours, dots, stacks and names', () => {
  assert.deepEqual(['14', '14:30', '2 pm', '12 am', '08.15', 'Jan'].map(hourOf), [14, 14.5, 14, 0, 8.25, Number.NaN])
  assert.equal(perDot(100, 10), 10)
  assert.equal(perDot(0, 10), 1)
  assert.deepEqual(spansOf([3, -2, 4], true).map(({ from, to }) => [from, to]), [[0, 3], [0, -2], [3, 7]])
  const boxes = Array.from({ length: 12 }, (_, i) => boxAround(i * 12, 0, 20, 14))
  assert.deepEqual(pickNames(boxes, true), [0, 2, 4, 6, 8, 10])
  assert.ok(pickNames(boxes, true, 3).includes(3))
  const half = sectorBox(100, 0.75, 0.5)
  assert.deepEqual([half.left, half.right, half.top, half.bottom].map(Math.round), [-100, 100, -100, 0])
  const fitted = fitCircle(300, 200, 0.75, 0.5, () => [])
  assert.ok(Math.abs(fitted.radius - 149) < 1)
})

test('the server HTML holds the marks, the names and the numbers', async () => {
  const html = await renderOnServer('radial-chart')
  assert.ok(html.match(/class="mark[^>]+d="M/g)?.length >= 12)
  assert.match(html, /<table/)
  assert.doesNotMatch(html, /NaN|undefined/)
})

test('the page takes over the server HTML without complaints', async () => {
  const item = await openItem('radial-chart', { hydrate: true })
  await item.page.waitForTimeout(400)
  assert.deepEqual(item.errors, [])
  await item.close()
})

test('every shape draws, inside the chart, without texts that touch', async () => {
  await withChart({}, async (page) => {
    for (const width of [340, 800]) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(80)
      for (const shape of SHAPES) {
        for (const extra of [{}, { stack: true, series: AB, now: 'Apr' }, { data: COLD }, { sweep: 180, turn: 270 }, { sweep: 90, turn: 45 }, { sweep: 270, turn: 200, values: true }, { values: true, target: 40 }, { data: HOURS, clock: true, now: '14:00' }]) {
          await set(page, { shape, ...extra })
          const name = `${width} ${shape} ${JSON.stringify({ ...extra, data: undefined, series: undefined })}`
          assert.deepEqual(await textProblems(page), [], name)
          assert.deepEqual(await broken(page), [], name)
          assert.ok(await page.locator('.mark').count() > 0, name)
        }
      }
    }
  })
})

test('negative values go to the other side of a clear zero ring', async () => {
  await withChart({ settings: { data: COLD } }, async (page) => {
    const zero = await page.$eval('.zero', ring => ring.getBBox().width / 2)
    const outer = await page.$$eval('.ring', rings => Math.max(...rings.map(ring => ring.getBBox().width / 2)))
    assert.ok(zero > 20 && zero < outer - 20)
    const distances = await page.$$eval('.mark', bars => bars.map((bar) => {
      const box = bar.getBBox()
      return Math.hypot(box.x + box.width / 2, box.y + box.height / 2)
    }))
    assert.ok(distances[0] < zero && distances[6] > zero)
    assert.ok((await texts(page, '.tick')).includes('0'))
  })
})

test('odd data gives no errors', async () => {
  const rows = (...values) => values.map((a, i) => ({ name: `Name ${i}`, a }))
  await withChart({}, async (page) => {
    for (const shape of SHAPES) {
      for (const data of [[], rows(5), rows(0, 0, 0), rows(3, 3), rows(null, 5, null), rows(null, null), rows(1e12, -4e11, 3), rows(-5, -8, -2), rows('x', undefined, 4), Array.from({ length: 365 }, (_, i) => ({ name: `Day ${i + 1}`, a: Math.sin(i) * 20 }))]) {
        for (const sweep of [360, 120]) {
          await set(page, { shape, data, sweep, stack: sweep === 360, now: 'Name 1', clock: sweep === 120, compare: 'a' }, 30)
          assert.deepEqual(await broken(page), [], `${shape} ${JSON.stringify(data).slice(0, 80)}`)
        }
      }
    }
    // Fewer rows while pointing.
    await set(page, { data: YEAR })
    await pointAt(page, 11 / 12)
    await set(page, { data: YEAR.slice(0, 2) })
    assert.equal(await page.locator('.slice.is-dimmed').count(), 0)
  })
})

test('the middle shows the moment you point at, and the rest dims', async () => {
  await withChart({ settings: { center: 'Fruit', caption: 'per month' } }, async (page) => {
    assert.deepEqual(await texts(page, '.center, .caption'), ['Fruit', 'per month'])
    await pointAt(page, 3 / 12)
    assert.deepEqual(await texts(page, '.center, .caption'), ['25', 'Apr'])
    assert.equal(await page.locator('.slice.is-dimmed').count(), 11)
    assert.equal(await page.locator('.tip').count(), 0)
    // Several values: the tooltip has them all.
    await set(page, { series: AB, stack: true })
    await pointAt(page, 3 / 12, 0.81)
    assert.match(await page.locator('.tip').textContent(), /Apr.*25.*Apples.*27.*Pears/s)
    // Not in the open part of the circle.
    await set(page, { sweep: 180, turn: 270 })
    await pointAt(page, 0.5, 0.2)
    assert.equal(await page.locator('.slice.is-dimmed').count(), 0)
    // A ring reacts to its distance.
    await set(page, { shape: 'rings', hole: 20 })
    await pointAt(page, 0.1, 0.97)
    assert.equal((await texts(page, '.caption'))[0], 'Jan')
  })
})

test('the keyboard walks through the moments and says them', async () => {
  await withChart({}, async (page) => {
    await page.locator('.plot').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.locator('[aria-live]').textContent(), 'Feb, Apples 15')
    await page.keyboard.press('End')
    assert.equal((await texts(page, '.caption'))[0], 'Dec')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.slice.is-dimmed').count(), 0)
    assert.equal(await page.locator('table tbody tr').count(), 12)
  })
})

test('a finger shows the values too', async () => {
  await withChart({ width: 390, touch: true }, async (page) => {
    const box = await page.locator('.plot').boundingBox()
    await page.touchscreen.tap(box.x + box.width / 2 + 90, box.y + box.height / 2)
    await page.waitForTimeout(100)
    assert.equal((await texts(page, '.caption'))[0], 'Apr')
  })
})

test('a clock has the hours in their place', async () => {
  await withChart({ settings: { data: HOURS, clock: true, now: '14:00' } }, async (page) => {
    assert.deepEqual(await texts(page, '.plot .name'), ['00', '03', '06', '09', '12', '15', '18', '21'])
    assert.equal(await page.locator('.hour').count(), 24)
    assert.equal(await page.locator('.now').count(), 1)
    // A day that starts at six has six at the same place.
    const before = await page.$$eval('.plot .name', all => all.map(one => [one.textContent.trim(), Math.round(one.getBBox().x)]).sort().join())
    await set(page, { data: [...HOURS.slice(6), ...HOURS.slice(0, 6)], clock: true })
    assert.equal(await page.$$eval('.plot .name', all => all.map(one => [one.textContent.trim(), Math.round(one.getBBox().x)]).sort().join()), before)
    await set(page, { data: Array.from({ length: 12 }, (_, i) => ({ name: `${i || 12}`, a: i })), clock: true })
    assert.deepEqual((await texts(page, '.plot .name')).slice(0, 3), ['12', '1', '2'])
  })
})

test('compare draws a quiet line with a name', async () => {
  await withChart({ settings: { compare: true, compareLabel: 'Last year' } }, async (page) => {
    // Without a key it takes the first numbers that are not a series yet.
    assert.deepEqual(await texts(page, '.legend li'), ['Apples', 'Last year'])
    assert.match(await page.$eval('.compare', line => line.getAttribute('d')), /^M.*Z$/)
    assert.equal(await page.locator('table tbody tr').first().textContent(), 'Jan1030')
    await set(page, { compare: 'before' })
    assert.equal(await page.locator('table tbody tr').first().textContent(), 'Jan1020')
    await set(page, { compare: 'before', shape: 'rings' })
    assert.equal(await page.locator('.compare').count(), 1)
    await set(page, { compare: 'nothing' })
    assert.equal(await page.locator('.compare').count(), 0)
  })
})

test('the entrance goes around like a hand and leaves nothing behind', async () => {
  await withChart({ reducedMotion: false, settings: { duration: 2 } }, async (page) => {
    await page.waitForTimeout(500)
    const size = i => page.$$eval('.slice', (all, at) => all[at].getBBox().width * all[at].getBBox().height, i)
    assert.ok(await size(0) > 0)
    assert.equal(await size(11), 0)
    await page.waitForFunction(() => !document.querySelector('.hand'), null, { timeout: 5000 })
    assert.ok(await size(11) > 0)
    // New numbers glide.
    const before = await size(0)
    await set(page, { duration: 2, data: YEAR.map((row, i) => i === 0 ? { ...row, a: 60 } : row) }, 120)
    const halfway = await size(0)
    await page.waitForTimeout(1000)
    assert.ok(halfway > before && await size(0) > halfway)
  })
})

test('loading, fill, target and values', async () => {
  await withChart({ settings: { loading: true } }, async (page) => {
    assert.equal(await page.locator('.mark').count(), 0)
    assert.equal(await page.locator('.loading .ring').count(), 1)
    await set(page, { fill: 'dither', target: 40, targetLabel: 'Goal', values: true })
    assert.match(await page.locator('.mark').first().getAttribute('fill'), /^url/)
    assert.deepEqual(await texts(page, '.target text'), ['Goal 40'])
    assert.ok((await texts(page, '.value')).includes('65'))
  })
})
