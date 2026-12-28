import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { countFrames, drops, framesDuring, middle, offBy, showDemo } from './gooeyLayer.mjs'

const HEAD = '.remco-gooey-list__head'
const open = async (options = {}) => {
  const item = await openItem('gooey-list', { settings: {}, ...options })
  await showDemo(item.page)
  await countFrames(item.page)
  await item.page.waitForTimeout(700)
  return item
}

test('the rows are in the server HTML', async () => {
  assert.match(await renderOnServer('gooey-list'), /Launch film/)
})

test('it opens to separate rows and closes again, and the loop stops', async () => {
  const { page, errors, close } = await open()
  try {
    const height = () => page.locator('.remco-gooey-list').evaluate(list => list.offsetHeight)
    assert.equal(await height(), 56)
    await page.locator(HEAD).click()
    await page.waitForTimeout(1500)
    assert.equal(await height(), 56 * 4 + 14 * 3)
    assert.ok(offBy(await drops(page), await middle(page, `${HEAD}, li`)) < 1)
    assert.equal(await framesDuring(page, 300), 0)
    await page.locator(HEAD).click()
    await page.waitForTimeout(1300)
    assert.equal(await height(), 56)
    assert.equal(await page.locator('li').first().isVisible(), false)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('keyboard: closed rows are skipped, open ones are not', async () => {
  const { page, close } = await open()
  try {
    await page.locator(HEAD).focus()
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('li'))), false)
    await page.locator(HEAD).focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    await page.keyboard.press('Tab')
    assert.match(await page.evaluate(() => document.activeElement.innerText), /Brand book/)
  } finally { await close() }
})

test('reduced motion: open at once', async () => {
  const { page, close } = await open({ reducedMotion: true })
  try {
    await page.locator(HEAD).click()
    await page.waitForTimeout(80)
    assert.ok(offBy(await drops(page), await middle(page, `${HEAD}, li`)) < 1)
    assert.ok(await page.getByText('Launch film').isVisible())
  } finally { await close() }
})

test('scrolled away while opening, the drawing still ends up under the rows', async () => {
  const { page, close } = await open()
  try {
    await page.locator(HEAD).click()
    await page.waitForTimeout(100)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(1600)
    assert.ok(offBy(await drops(page), await middle(page, `${HEAD}, li`)) < 1)
    assert.equal(await framesDuring(page, 200), 0)
  } finally { await close() }
})
