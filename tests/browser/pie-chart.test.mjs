import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// Items import their helpers without `.ts`, which Node doesn't know by itself.
const hooks = registerHooks({ resolve: (path, context, next) => next(path.endsWith('_shared/chart') ? `${path}.ts` : path, context) })
const { placeSlices, slicePath } = await import('../../library/pie-chart/slice.ts')
hooks.deregister()

const parts = (...values) => values.map((value, i) => ({ label: `Part ${i + 1}`, value }))

// Mostly with reduced motion: then there is no entrance or glide to wait for.
async function withPie(options, run) {
  const item = await openItem('pie-chart', { width: 720, height: 900, reducedMotion: true, ...options })
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await item.page.waitForTimeout(options.reducedMotion === false ? 1500 : 100)
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const set = async (page, settings) => {
  await page.evaluate(value => remco.set(value), settings)
  await page.waitForTimeout(100)
}
/** How much of each slice is painted, as a share of all of them. */
const areas = page => page.$$eval('.slice', (paths) => {
  const sizes = paths.map((path) => {
    const box = path.getBBox()
    let inside = 0
    for (let x = box.x; x < box.x + box.width; x += 2) {
      for (let y = box.y; y < box.y + box.height; y += 2) if (path.isPointInFill(new DOMPoint(x, y))) inside++
    }
    return inside
  })
  const total = sizes.reduce((sum, size) => sum + size, 0)
  return sizes.map(size => size / total)
})
/** Moves the mouse to the middle of the ring at this part of the circle, in turns. */
async function pointAt(page, turn, distance = 0.83) {
  const box = await page.locator('.plot').boundingBox()
  const radius = await page.$eval('.slice', path => path.ownerSVGElement.querySelector('g').getBBox().height / 2)
  const angle = (turn - 0.25) * Math.PI * 2
  await page.mouse.move(box.x + box.width / 2 + Math.cos(angle) * radius * distance, box.y + box.height / 2 + Math.sin(angle) * radius * distance)
}

test('slices fill the circle, and tiny ones stay wide enough to see', () => {
  const places = placeSlices([50, 30, 20], [true, true, true], 0.004)
  assert.deepEqual(places.map(({ to }) => Number(to.toFixed(6))), [0.5, 0.8, 1])
  const tiny = placeSlices([1e9, 1, 1], [true, true, true], 0.004)
  assert.ok(Math.abs(tiny[1].to - tiny[1].from - 0.004) < 1e-9)
  assert.ok(Math.abs(tiny[2].to - 1) < 1e-9)
  assert.deepEqual(placeSlices([], [], 0.004), [])
  assert.deepEqual(placeSlices([0], [false], 0.004), [{ from: 0, to: 0 }])
  assert.ok(Math.abs(placeSlices(Array(300).fill(1), Array(300).fill(true), 0.004).at(-1).to - 1) < 1e-9)
})
test('the shape of a slice is always valid', () => {
  for (const inner of [0, 0.5, 3, 80, 135]) {
    for (const turn of [0, 0.0001, 0.004, 0.02, 0.25, 0.4999, 0.5, 0.5001, 0.75, 0.999, 1]) {
      for (const corner of [0, 5, 100]) assert.doesNotMatch(slicePath(inner, 150, 0.1, 0.1 + turn, 2, corner), /NaN|Infinity|undefined|e-/, `${inner} ${turn} ${corner}`)
    }
  }
})
test('the server HTML holds the whole pie, the total and all numbers', async () => {
  const html = await renderOnServer('pie-chart')
  assert.equal(html.match(/<path class="slice"[^>]* d="M/g)?.length, 6)
  assert.match(html, /class="center"[^>]*>169</)
  assert.match(html, /Waste heat<\/th>.*?>2<.*?>1\.2%</s)
  assert.doesNotMatch(html, /NaN|undefined/)
})
test('sizes match the numbers and the gap is as wide at every radius', () => withPie({ settings: { data: parts(50, 30, 20), radius: 0 } }, async (page) => {
  const sizes = await areas(page)
  for (const [i, share] of [0.5, 0.3, 0.2].entries()) assert.ok(Math.abs(sizes[i] - share) < 0.01, `${sizes}`)
  // Walk across the gap between the first two, which is exactly at the bottom.
  for (const hole of [66, 10, 0]) {
    await set(page, { data: parts(50, 30, 20), radius: 0, hole })
    const gaps = await page.$$eval('.slice', (paths, hole) => {
      const radius = paths[0].ownerSVGElement.querySelector('g').getBBox().height / 2
      return [hole / 100 + 0.08, 0.8, 0.97].map((part) => {
        let empty = 0
        for (let x = -6; x < 6; x += 0.05) if (!paths.some(path => path.isPointInFill(new DOMPoint(x, radius * part)))) empty += 0.05
        return empty
      })
    }, hole)
    for (const gap of gaps) assert.ok(Math.abs(gap - 2) < 0.15, `hole ${hole}: ${gaps}`)
  }
}))
test('the slice under the pointer lifts and tells its value and share', () => withPie({ settings: { data: parts(50, 30, 20) } }, async (page) => {
  await pointAt(page, 0.65)
  await page.waitForTimeout(400)
  assert.match(await page.textContent('.tip'), /Part 2.*30.*30%/s)
  const moves = await page.$$eval('.slice', paths => paths.map((path) => {
    const { e, f } = new DOMMatrix(getComputedStyle(path).transform)
    return Math.round(Math.hypot(e, f))
  }))
  assert.deepEqual(moves, [0, 6, 0])
  const [tip, center] = [await page.locator('.tip').boundingBox(), await page.locator('.center').boundingBox()]
  assert.ok(tip.x + tip.width < center.x, 'the tooltip leaves the total free')
  await pointAt(page, 0.65, 0.2)
  await page.waitForFunction(() => !document.querySelector('.tip'))
}))
test('a sliver is easy to point at', () => withPie({ settings: { data: parts(500, 1, 500) } }, async (page) => {
  await pointAt(page, 0.51)
  await page.waitForSelector('.tip')
  assert.match(await page.textContent('.tip'), /Part 2.*0\.1%/s)
}))
test('the smallest parts go together, and every slice keeps its colour', () => withPie({}, async (page) => {
  const data = parts(5, 40, 3, 30, 20, 2, 10)
  await set(page, { data, max: 7 })
  const fills = () => page.$$eval('.slice', paths => paths.map(path => path.getAttribute('fill')))
  const all = await fills()
  assert.equal(all.length, 7)
  await set(page, { data, max: 4, other: 'The rest' })
  assert.deepEqual(await fills(), [all[1], all[3], all[4], '#8a8a8a'])
  assert.match(await page.textContent('.label:last-of-type'), /The rest\s*18%/)
  assert.equal(await page.locator('tbody tr').count(), 7)
}))
test('names stand beside the slices without touching, or in a list when there is no room', () => withPie({}, async (page) => {
  const boxes = await page.$$eval('.label', labels => labels.map((label) => {
    const all = [...label.querySelectorAll('text')].map(text => text.getBoundingClientRect())
    return { left: Math.min(...all.map(b => b.left)), right: Math.max(...all.map(b => b.right)), top: all[0].top, bottom: all[1].bottom }
  }))
  assert.equal(boxes.length, 6)
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)))
  await set(page, { data: parts(990, 1, 2, 1, 3, 2) })
  assert.equal(await page.locator('.list li').count(), 6, 'lines would cross the pie')
  await set(page, { labels: 'none' })
  assert.equal(await page.locator('.list, .label').count(), 0)
  await set(page, { labels: 'list' })
  await page.hover('.list li:nth-child(2)')
  assert.match(await page.textContent('.tip'), /Wind/)
}))
test('on a small phone the list appears and nothing sticks out', () => withPie({ width: 320, height: 740, touch: true }, async (page) => {
  assert.equal(await page.locator('.list li').count(), 6)
  await set(page, { data: [{ label: 'Averyveryverylongnamewithoutanyspacesinitatallreally', value: 1234567890123 }, { label: 'B', value: 9 }] })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  await page.tap('.list li:first-child')
  assert.match(await page.textContent('.tip'), /1,234,567,890,123.*>99\.9%/s)
  await page.waitForTimeout(250)
  const tip = await page.locator('.tip').boundingBox()
  assert.ok(tip.x >= 0 && tip.x + tip.width <= 320)
}))
test('zero, missing, negative and no values at all', () => withPie({}, async (page) => {
  await set(page, { data: parts(6, 0, null, -4, 2) })
  assert.equal(await page.locator('.slice').count(), 2)
  assert.equal(await page.textContent('.center'), '8')
  assert.deepEqual(await page.$$eval('tbody tr', rows => rows.map(row => row.textContent)), ['Part 1675%', 'Part 20–', 'Part 3––', 'Part 4−4–', 'Part 5225%'])
  for (const data of [[], parts(0, 0), parts(-1, null), parts(12), Array.from({ length: 250 }, (_, i) => ({ label: `${i}`, value: i }))]) {
    await page.evaluate(() => document.querySelector('.plot').focus())
    await page.keyboard.press('End')
    await set(page, { data, max: 300 })
    assert.doesNotMatch(await page.innerHTML('.remco-pie-chart'), /NaN|undefined|Infinity/)
  }
  assert.equal(await page.locator('.slice').count(), 249)
}))
test('new data glides', () => withPie({ reducedMotion: false, settings: { data: parts(50, 50) } }, async (page) => {
  await page.evaluate(() => remco.set({ data: [{ label: 'Part 1', value: 90 }, { label: 'Part 2', value: 10 }] }))
  await page.waitForTimeout(150)
  const [first] = await areas(page)
  assert.ok(first > 0.51 && first < 0.89, `${first}`)
  await page.waitForTimeout(900)
  assert.ok((await areas(page))[0] > 0.88)
}))
test('sweeps open once it is on the screen, and leaves no errors when removed halfway', async () => {
  const item = await openItem('pie-chart', { width: 720 })
  try {
    assert.equal(await item.page.textContent('.center'), '0')
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await item.page.waitForFunction(() => Number(document.querySelector('.center').textContent) > 20)
    await item.page.evaluate(() => remco.show(false))
    await item.page.waitForTimeout(300)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
})
test('with reduced motion the pie is simply there and jumps to new data', () => withPie({}, async (page) => {
  assert.equal(await page.textContent('.center'), '169')
  await page.click('text=Winter')
  assert.equal(await page.textContent('.center'), '201')
}))

test('the server sends the list along for narrow screens, so the page does not jump', async () => {
  const { page, errors, close } = await openItem('pie-chart', { hydrate: true, width: 360, height: 800 })
  try {
    const height = () => page.evaluate(() => document.querySelector('.remco-pie-chart').offsetHeight)
    const after = await height()
    const html = await renderOnServer('pie-chart')
    await page.evaluate((html) => { document.querySelector('#app').innerHTML = html }, html)
    assert.ok(Math.abs(await height() - after) < 2, `${await height()} and ${after}`)
    await page.setViewportSize({ width: 800, height: 800 })
    assert.equal(await page.locator('.list').isVisible(), false)
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})
