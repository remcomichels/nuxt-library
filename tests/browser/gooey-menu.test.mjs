import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { countFrames, drops, framesDuring, middle, offBy, showDemo } from './gooeyLayer.mjs'

const MAIN = '.remco-gooey-menu__button'
const ITEMS = '.remco-gooey-menu__item'
const open = async (options = {}) => {
  const item = await openItem('gooey-menu', { settings: {}, ...options })
  await showDemo(item.page)
  await countFrames(item.page)
  await item.page.waitForTimeout(700)
  return item
}

test('the buttons are in the server HTML', async () => {
  const html = await renderOnServer('gooey-menu')
  assert.match(html, /New file/)
  assert.match(html, /aria-expanded="false"/)
})

test('it opens and closes, the drops lie under the buttons, and the loop stops', async () => {
  const { page, errors, close } = await open()
  try {
    assert.equal(await framesDuring(page, 200), 0)
    assert.equal(await page.locator(ITEMS).first().isVisible(), false)
    await page.locator(MAIN).click()
    await page.waitForTimeout(1500)
    const [main, ...items] = await middle(page, `${MAIN}, ${ITEMS}`)
    for (const item of items) assert.ok(Math.abs(Math.hypot(item.x - main.x, item.y - main.y) - 84) < 1)
    assert.ok(items.every(item => item.y < main.y), 'they open upwards')
    assert.ok(offBy(await drops(page), [main, ...items]) < 1)
    assert.equal(await framesDuring(page, 300), 0, 'no frames when nothing moves')
    await page.locator(MAIN).click()
    await page.waitForTimeout(1300)
    assert.equal(await page.locator(ITEMS).first().isVisible(), false)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('keyboard: Escape closes and gives focus back, a click next to it closes too', async () => {
  const { page, close } = await open()
  try {
    await page.locator(MAIN).focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'New file')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator(MAIN).getAttribute('aria-expanded'), 'false')
    assert.ok(await page.locator(MAIN).evaluate(button => button === document.activeElement))
    await page.locator(MAIN).click()
    await page.mouse.click(5, 5)
    assert.equal(await page.locator(MAIN).getAttribute('aria-expanded'), 'false')
  } finally { await close() }
})

test('a full circle spreads the buttons evenly, and a line puts them behind each other', async () => {
  const { page, close } = await open({ settings: { spread: 360, open: true } })
  try {
    await page.waitForTimeout(800)
    const [main, ...items] = await middle(page, `${MAIN}, ${ITEMS}`)
    const gaps = items.map((item, i) => Math.hypot(item.x - items[(i + 1) % 4].x, item.y - items[(i + 1) % 4].y))
    assert.ok(Math.max(...gaps) - Math.min(...gaps) < 1, String(gaps))
    await page.evaluate(() => window.remco.set({ layout: 'line', direction: 'right', distance: 70, open: true }))
    await page.waitForTimeout(1300)
    const line = await middle(page, ITEMS)
    const [now] = await middle(page, MAIN)
    line.forEach((item, i) => assert.ok(Math.abs(item.x - now.x - 70 * (i + 1)) < 1 && Math.abs(item.y - now.y) < 1))
    assert.ok(main)
  } finally { await close() }
})

test('reduced motion: open at once', async () => {
  const { page, close } = await open({ reducedMotion: true })
  try {
    await page.locator(MAIN).click()
    await page.waitForTimeout(80)
    const all = await middle(page, `${MAIN}, ${ITEMS}`)
    assert.ok(Math.abs(Math.hypot(all[1].x - all[0].x, all[1].y - all[0].y) - 84) < 1)
    assert.ok(offBy(await drops(page), all) < 1)
  } finally { await close() }
})

test('unmounting mid-movement leaves nothing running', async () => {
  const { page, errors, close } = await open({ settings: { duration: 2 } })
  try {
    await page.locator(MAIN).click()
    await page.waitForTimeout(200)
    await page.evaluate(() => window.remco.show(false))
    await page.waitForTimeout(100)
    assert.equal(await framesDuring(page, 200), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})
