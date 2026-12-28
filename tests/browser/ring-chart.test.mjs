import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const COMPONENT = join(import.meta.dirname, '../../library/ring-chart/RingChart.vue')
const QUICK = { duration: 0 }

async function withChart(options, run) {
  const item = await openItem('ring-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await item.page.waitForTimeout(150)
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const list = (...rows) => rows.map(([label, value, max]) => ({ label, value, max }))
const setData = async (page, data, more = {}) => {
  await page.evaluate(settings => remco.set(settings), { ...QUICK, data, ...more })
  await page.waitForTimeout(900)
}
/** Per ring: the length of the coloured line in turns, and whether it has an end on top. */
const drawn = page => page.evaluate(() => [...document.querySelectorAll('.ring')].map((ring) => {
  const full = Math.PI * 2 * ring.querySelector('.track').r.baseVal.value
  return { turns: (ring.querySelector('.value')?.getTotalLength() ?? 0) / full, over: Boolean(ring.querySelector('.end')), radius: full / Math.PI / 2 }
}))
const near = (actual, expected, off = 0.005) => assert.ok(Math.abs(actual - expected) <= off, `${actual} is not ${expected}`)
/** Moves the mouse onto a ring, at the right-hand side. */
async function pointAt(page, i) {
  const box = await page.locator('.plot').boundingBox()
  const { radius } = (await drawn(page))[i]
  await page.mouse.move(box.x + box.width / 2 + radius, box.y + box.height / 2)
}

test('the server HTML holds the drawn rings and the numbers', async () => {
  const html = await renderOnServer('ring-chart')
  assert.equal(html.match(/class="value"/g).length, 3)
  assert.match(html, /<td[^>]*>5,480 m<\/td>.*?<td[^>]*>4,200 m<\/td>.*?<td[^>]*>130%<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined/)
})

test('hydrates without a mismatch', async () => {
  const item = await openItem('ring-chart', { hydrate: true })
  await item.close()
  assert.deepEqual(item.errors, [])
})

test('the rings wind up one after another', () => withChart({ settings: { duration: 3 } }, async (page) => {
  await page.waitForTimeout(700)
  const [first, second, third] = await drawn(page)
  assert.ok(first.turns > 0.1 && first.turns < 0.8, `${first.turns}`)
  assert.ok(first.turns / 0.8 > second.turns / 1.3 && second.turns >= third.turns)
  assert.equal(third.turns, 0)
  await page.waitForFunction(() => document.querySelectorAll('.ring .value').length === 3 && document.querySelector('.ring .end'), null, { timeout: 5000 })
}))

test('the length matches the numbers, and past the goal the end lies on top', () => withChart({ settings: QUICK }, async (page) => {
  await setData(page, list(['A', 25, 100], ['B', 3, 4], ['C', 100, 100], ['D', 130, 100]))
  const rings = await drawn(page)
  ;[0.25, 0.75, 1, 1].forEach((turns, i) => near(rings[i].turns, turns))
  assert.deepEqual(rings.map(ring => ring.over), [false, false, true, true])
  // 1.3 turns ends at 108 degrees from the top.
  const end = await page.evaluate(() => {
    const path = document.querySelectorAll('.ring')[3].querySelector('.end')
    const { x, y } = path.getPointAtLength(path.getTotalLength())
    return Math.atan2(x - 160, 160 - y) * 180 / Math.PI
  })
  near(end, 108, 0.5)
}))

test('pointing at a ring shows its percentage, the middle shows nothing', () => withChart({ settings: QUICK }, async (page) => {
  await pointAt(page, 1)
  await page.waitForSelector('.tip')
  assert.match(await page.textContent('.tip'), /Climbed.*130%.*5,480 m \/ 4,200 m/s)
  assert.equal(await page.locator('.ring.is-dimmed').count(), 2)
  const box = await page.locator('.plot').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForFunction(() => !document.querySelector('.tip'))
  await page.locator('.names li').first().hover()
  assert.equal(await page.locator('.ring.is-dimmed').count(), 2)
}))

test('strange values never break it, and a shorter list is fine while pointing', () => withChart({ settings: QUICK }, async (page) => {
  await setData(page, list(['Zero', 0, 100], ['Negative', -20, 50], ['Missing', null, 10], ['No goal', 5, 0], ['Huge', 1e15, 3], ['Almost', 99.7, 100], ['Tiny', 0.004, 1]))
  const rings = await drawn(page)
  assert.deepEqual(rings.slice(0, 4).map(ring => ring.turns), [0, 0, 0, 0])
  const cells = await page.locator('td:last-child').allTextContents()
  assert.deepEqual([...cells.slice(0, 4), ...cells.slice(5)], ['0%', '−40%', '–', '–', '99%', '<1%'])
  assert.doesNotMatch(await page.innerHTML('.remco-ring-chart'), /NaN|undefined|Infinity/)
  await page.focus('.plot')
  await page.keyboard.press('End')
  await page.waitForSelector('.tip')
  await setData(page, list(['One', 1, 2]))
  assert.equal(await page.locator('.tip').count(), 0)
  await setData(page, [])
  assert.equal(await page.locator('.empty').count(), 1)
  assert.doesNotMatch(await page.innerHTML('.remco-ring-chart'), /NaN|undefined|Infinity/)
}))

test('new data glides', () => withChart({ settings: QUICK }, async (page) => {
  await page.getByRole('button', { name: 'Week 1' }).click()
  await page.waitForTimeout(120)
  const [between] = await drawn(page)
  assert.ok(between.turns < 0.795 && between.turns > 0.3, `${between.turns}`)
  await page.waitForTimeout(900)
  near((await drawn(page))[0].turns, 41 / 140)
}))

test('thickness and gap react, and many rings leave the middle open', () => withChart({ settings: QUICK }, async (page) => {
  await page.evaluate(() => remco.set({ duration: 0, thickness: 10, gap: 8 }))
  await page.waitForTimeout(100)
  const [a, b] = await drawn(page)
  near(a.radius, 155, 0.01)
  near(a.radius - b.radius, 18, 0.01)
  await setData(page, list(...Array.from({ length: 14 }, (_, i) => [`Ring ${i}`, i, 10])), { thickness: 40 })
  assert.ok((await drawn(page)).at(-1).radius > 40)
}))

test('one ring shows its percentage in the middle', () => withChart({}, async (page) => {
  const text = await page.evaluate(async (path) => {
    remco.show(false)
    const vueUrl = (await (await fetch('/main.js')).text()).match(/from\s*"([^"]*\/vue\.[^"]*)"/)[1]
    const { createApp } = await import(vueUrl)
    const { default: RingChart } = await import(`/@fs${path}`)
    const box = document.createElement('div')
    document.body.prepend(box)
    createApp(RingChart, { data: [{ label: 'Seats', value: 184, max: 250 }], label: 'Seats', duration: 0 }).mount(box)
    return box.querySelector('.middle').textContent
  }, COMPONENT)
  assert.equal(text.trim(), '74%')
}))

test('on a phone the names go below and nothing sticks out', () => withChart({ width: 320, height: 740, touch: true, settings: QUICK }, async (page) => {
  await setData(page, list(['A very long name for a ring, longer than the screen is wide', 1234567, 1000000], ['Unbreakable'.repeat(8), 9876543210, 10000000000]))
  const [rings, names] = await Promise.all(['.rings', '.names'].map(selector => page.locator(selector).boundingBox()))
  assert.ok(names.y >= rings.y + rings.height)
  near(rings.width, rings.height, 1)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
}))

test('with reduced motion the rings are simply there, and it unmounts cleanly', () => withChart({ reducedMotion: true }, async (page) => {
  near((await drawn(page))[0].turns, 0.8)
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(200)
}))

test('unmounting during the entrance gives no errors', () => withChart({ settings: { duration: 3 } }, async (page) => {
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(300)
}))
