import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const ZONES = [{ to: 20, label: 'Low' }, { to: 60, label: 'Fine' }, { to: 100, label: 'Full' }]
const BASE = { value: 50, min: 0, max: 100, zones: ZONES, target: 80, targetLabel: 'Goal', label: 'Battery', caption: '', duration: 0 }

// `format` can't travel to the page as a setting, so it is put back to the default there.
async function withGauge(settings, run, options = {}) {
  const item = await openItem('gauge-chart', { settings: { ...BASE, ...settings }, ...options })
  const set = async (next, wait = 900) => {
    await item.page.evaluate(next => remco.set({ ...next, format: undefined }), { ...BASE, ...settings, ...next })
    await item.page.waitForTimeout(wait)
  }
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await set({})
    await run(item.page, set)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const number = page => page.locator('.number').textContent()
/** Which part of the ticks is lit, from 0 to 1. */
const lit = page => page.$$eval('.tick', ticks => ticks.reduce((sum, tick) => sum + (Number(tick.getAttribute('stroke-opacity')) - 0.32) / 0.68, 0) / ticks.length)
const near = (actual, expected, margin, text) => assert.ok(Math.abs(actual - expected) <= margin, `${text}: ${actual}, expected ${expected}`)

test('the server HTML holds the lit arc, the number and one value with its range', async () => {
  const html = await renderOnServer('gauge-chart')
  assert.match(html, /class="number"[^>]*>23</)
  assert.match(html, /aria-label="Wind at Skarholm pier: 23 kn, Fresh, 0 kn – 50 kn, Ferry stops 34 kn"/)
  assert.ok(html.match(/<line/g).length > 40)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('the arc matches the value, also outside the range and when it changes', () => withGauge({}, async (page, set) => {
  near(await lit(page), 0.5, 0.01, 'half')
  await set({ value: 25.5 }, 250)
  const between = Number(await number(page))
  assert.ok(between > 25.5 && between < 50, `counting: ${between}`)
  near(await lit(page), between / 100, 0.03, 'arc and number together')
  await page.waitForTimeout(700)
  assert.equal(await number(page), '25.5')
  await set({ value: 140 })
  near(await lit(page), 1, 0.001, 'above the range')
  assert.equal(await number(page), '140')
  assert.match(await page.textContent('.state'), /Full/)
  await set({ value: -30 })
  near(await lit(page), 0, 0.001, 'below the range')
  assert.equal(await number(page), '-30')
  assert.match(await page.textContent('.state'), /Low/)
  await set({ min: -50, max: 50, value: 0, zones: [], target: undefined })
  near(await lit(page), 0.5, 0.01, 'range around zero')
}))

test('the solid arc ends at the angle of the value', () => withGauge({ variant: 'solid', zones: [], target: undefined, sweep: 180 }, async (page, set) => {
  for (const value of [25, 50, 100]) {
    await set({ value })
    const { track, arc } = await page.evaluate(() => {
      const box = name => { const { x, y, width, height } = document.querySelector(name).getBBox(); return { x, y, width, height } }
      return { track: box('.track'), arc: box('.lit') }
    })
    const radius = track.width / 2
    near(arc.x + arc.width, track.x + radius * (value === 25 ? 1 - Math.cos(Math.PI / 4) * (radius - 20) / radius : value / 50), 3, `at ${value}`)
  }
}))

test('zones and target show their values, by mouse and by keyboard', () => withGauge({}, async (page) => {
  const box = await page.locator('.plot').boundingBox()
  const over = async (selector, index) => {
    const spot = await page.locator(selector).nth(index).evaluate((line) => {
      const { left, top, width, height } = line.getBoundingClientRect()
      return [left + width / 2, top + height / 2]
    })
    await page.mouse.move(...spot)
    await page.waitForTimeout(300)
  }
  await over('.tick', 2)
  assert.match(await page.textContent('.tip'), /Low.*0 – 20/s)
  assert.ok(await page.locator('.tick.is-dimmed').count() > 20)
  const [tip, text] = [await page.locator('.tip').boundingBox(), await page.locator('.number').boundingBox()]
  assert.ok(tip.x + tip.width < text.x, 'the tooltip leaves the number free')
  await over('.mark', 0)
  assert.match(await page.textContent('.tip'), /80.*Goal/s)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForFunction(() => !document.querySelector('.tip'))
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('[aria-live]'), /Fine, 20 – 60/)
}))

test('no odd input gives broken output', () => withGauge({}, async (page, set) => {
  const cases = [
    { value: null }, { value: 0 }, { min: 5, max: 5, value: 5 }, { min: 100, max: 0 }, { value: 1.5e15, max: 2e15 }, { value: Number.NaN },
    { zones: [{ to: Infinity, label: 'All' }] }, { zones: [{ to: 30, label: 'Only the start' }], value: 70 }, { thickness: 500 }, { height: 60 }, { sweep: 360, variant: 'solid' },
  ]
  for (const next of cases) {
    await set(next, 250)
    assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/, JSON.stringify(next))
  }
  await set({ value: null })
  assert.equal(await number(page), '–')
  assert.equal(await page.locator('.state').count(), 0)
}))

test('texts fit and never overlap, at any sweep and on a small phone', () => withGauge({}, async (page, set) => {
  const long = 'The average of every sensor along the northern harbour wall during the last hour'
  for (const width of [320, 720]) {
    await page.setViewportSize({ width, height: 800 })
    for (const sweep of [180, 240, 300, 360]) {
      for (const [value, target] of [[50, 80], [1234567.89, 50], [7, 0], [7, 100]]) {
        await set({ sweep, value, target, caption: long }, 60)
        const problems = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('.plot text')].map(text => ({ text: text.textContent, ...text.getBoundingClientRect().toJSON() }))
          const plot = document.querySelector('.plot').getBoundingClientRect()
          const out = boxes.filter(box => box.left < -1 || box.right > innerWidth + 1 || box.top < plot.top - 4 || box.bottom > plot.bottom + 4).map(box => `cut off: ${box.text}`)
          // A number has empty space above and below its digits.
          const tight = boxes.map(box => ({ ...box, top: box.top + box.height * 0.2, bottom: box.bottom - box.height * 0.2 }))
          tight.forEach((a, i) => tight.slice(i + 1).forEach((b) => {
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(`overlap: ${a.text} / ${b.text}`)
          }))
          return out
        })
        assert.deepEqual(problems, [], `${width}px, ${sweep}°, value ${value}, target ${target}`)
      }
    }
  }
}))

test('the number counts along in the entrance, and unmounting halfway is fine', async () => {
  const item = await openItem('gauge-chart', { settings: { duration: 1 } })
  try {
    assert.equal(await item.page.locator('.number').textContent(), '0kn')
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await item.page.waitForFunction(() => { const now = parseInt(document.querySelector('.number').textContent); return now > 0 && now < 23 })
    await item.page.evaluate(() => remco.show(false))
    await item.page.waitForTimeout(200)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
})

test('with reduced motion the value is there at once', async () => {
  const item = await openItem('gauge-chart', { reducedMotion: true })
  try {
    assert.equal(await item.page.locator('.number').textContent(), '23kn')
    await item.page.evaluate(() => document.querySelectorAll('.moments button')[2].click())
    assert.equal(await item.page.locator('.number').textContent(), '41kn')
  } finally {
    await item.close()
  }
})
