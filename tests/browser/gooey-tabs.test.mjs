import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { countFrames, drops, framesDuring, middle, offBy, showDemo } from './gooeyLayer.mjs'

const TABS = '.remco-gooey-tabs__tab'
const open = async (options) => {
  const item = await openItem('gooey-tabs', options)
  await showDemo(item.page)
  await countFrames(item.page)
  await item.page.waitForTimeout(700)
  return item
}

test('the tabs are in the server HTML, and one is chosen', async () => {
  const html = await renderOnServer('gooey-tabs')
  assert.match(html, /Journal/)
  assert.equal(html.match(/aria-current="true"/g).length, 1)
})

test('both drops go to the chosen tab, one after the other, and the loop stops', async () => {
  const { page, errors, close } = await open()
  try {
    const tabs = await middle(page, TABS)
    assert.ok(offBy(await drops(page), [tabs[0], tabs[0]]) < 1.5)
    await page.locator(TABS).nth(2).click()
    await page.waitForTimeout(150)
    const [first, second] = await drops(page)
    assert.ok(first.x > second.x + 5, `${first.x} is ahead of ${second.x}`)
    await page.waitForTimeout(1500)
    assert.ok(offBy(await drops(page), [tabs[2], tabs[2]]) < 1.5)
    assert.equal(await framesDuring(page, 300), 0)
    assert.equal(await page.locator('[aria-current]').innerText(), 'Journal')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('every look puts its drop at the tab, also after changing the look or the window', async () => {
  const { page, close } = await open({ settings: { modelValue: 1 } })
  try {
    for (const look of ['line', 'dots', 'pill']) {
      await page.evaluate(value => window.remco.set({ look: value, modelValue: 1 }), look)
      await page.waitForTimeout(1400)
      const tab = (await middle(page, TABS))[1]
      const [drop] = await drops(page)
      assert.ok(Math.abs(drop.x - tab.x) < 1.5, look)
      assert.equal(await page.locator('.remco-goo-layer rect').count(), look === 'dots' ? 6 : 2)
    }
    await page.setViewportSize({ width: 390, height: 800 })
    await page.waitForTimeout(1400)
    assert.ok(Math.abs((await drops(page))[0].x - (await middle(page, TABS))[1].x) < 1.5)
  } finally { await close() }
})

test('reduced motion: the drop is there at once', async () => {
  const { page, close } = await open({ reducedMotion: true })
  try {
    await page.locator(TABS).nth(3).click()
    await page.waitForTimeout(80)
    assert.ok(Math.abs((await drops(page))[1].x - (await middle(page, TABS))[3].x) < 1.5)
  } finally { await close() }
})
