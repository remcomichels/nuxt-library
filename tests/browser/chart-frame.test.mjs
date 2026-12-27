// The parts every chart shares, tested through the line chart.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const CHART = '.remco-chart'
async function withChart(options, run) {
  const item = await openItem('line-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const settled = page => page.waitForFunction(() => !document.querySelector('.line').hasAttribute('stroke-dasharray'))

test('the server HTML holds the drawn chart and its numbers', async () => {
  const html = await renderOnServer('line-chart')
  assert.match(html, /<path[^>]+d="M/)
  assert.match(html, /<td[^>]*>2,940<\/td>/)
  assert.doesNotMatch(html, /stroke-dasharray|NaN/)
})
test('waits below the screen, then draws itself once', async () => {
  const item = await openItem('line-chart')
  try {
    assert.match(await item.page.getAttribute('.line', 'stroke-dasharray'), /^0 /)
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await settled(item.page)
  } finally {
    await item.close()
  }
})
test('the mouse shows and hides the values', () => withChart({}, async (page) => {
  await settled(page)
  const box = await page.locator('.plot').boundingBox()
  await page.mouse.move(box.x + box.width - 20, box.y + 100)
  assert.match(await page.textContent('.tip'), /Dec.*530.*1,720/s)
  await page.mouse.move(box.x + box.width / 2, box.y - 60)
  await page.waitForFunction(() => !document.querySelector('.tip'))
}))
test('the tooltip stays inside the chart, also on a phone', () => withChart({ width: 360, height: 740, touch: true }, async (page) => {
  await settled(page)
  const box = await page.locator('.plot').boundingBox()
  for (const part of [0.02, 0.3, 0.5, 0.7, 0.98]) {
    await page.touchscreen.tap(box.x + box.width * part, box.y + 120)
    await page.waitForTimeout(250)
    const tip = await page.locator('.tip').boundingBox()
    assert.ok(tip.x >= box.x - 1 && tip.x + tip.width <= box.x + box.width + 1, `at ${part}`)
    assert.ok(tip.y >= box.y - 1 && tip.y + tip.height <= box.y + box.height + 1, `at ${part}`)
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360)
}))
test('the arrow keys walk through the values and are read aloud', () => withChart({}, async (page) => {
  await settled(page)
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('[aria-live]'), /Feb, Coast 520, Mountains 1,510/)
  await page.keyboard.press('End')
  assert.match(await page.textContent('.tip'), /Dec/)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.tip'))
}))
test('new data glides, and a shorter list gives no errors', () => withChart({}, async (page) => {
  await settled(page)
  const before = await page.getAttribute('.line', 'd')
  await page.evaluate(() => remco.set({ data: [{ month: 'A', coast: 5, mountain: null }, { month: 'B', coast: 9, mountain: 2 }] }))
  await page.waitForTimeout(1000)
  assert.notEqual(await page.getAttribute('.line', 'd'), before)
  await page.evaluate(() => remco.set({ data: [] }))
  await page.waitForTimeout(200)
  assert.doesNotMatch(await page.innerHTML(CHART), /NaN|undefined/)
}))
test('with reduced motion the chart is simply there', () => withChart({ reducedMotion: true }, async (page) => {
  assert.equal(await page.getAttribute('.line', 'stroke-dasharray'), null)
}))
test('follows the width of the page', () => withChart({}, async (page) => {
  await page.setViewportSize({ width: 500, height: 900 })
  await page.waitForFunction(() => document.querySelector('.plot svg').getAttribute('viewBox').startsWith('0 0 500 '))
}))
