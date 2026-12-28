import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { countFrames, drops, framesDuring, middle, showDemo } from './gooeyLayer.mjs'

const THUMB = '.remco-gooey-slider__thumb'
const open = async (options) => {
  const item = await openItem('gooey-slider', options)
  await showDemo(item.page)
  await countFrames(item.page)
  await item.page.waitForTimeout(700)
  return { ...item, input: await item.page.locator('input').boundingBox() }
}

test('it is an ordinary slider in the server HTML', async () => {
  assert.match(await renderOnServer('gooey-slider'), /type="range"[^>]*aria-label="Volume"/)
})

test('the drop is under the mouse while dragging, stretches, and the loop stops', async () => {
  const { page, errors, close, input } = await open()
  try {
    const y = input.y + input.height / 2
    const travel = input.width - 32
    await page.mouse.move(input.x + 16 + travel * 0.4, y)
    await page.mouse.down()
    let widest = 0
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(input.x + 16 + travel * (0.4 + i * 0.05), y)
      await page.waitForTimeout(16)
      const drop = (await drops(page)).at(-1)
      widest = Math.max(widest, drop.width / drop.height)
    }
    assert.ok(widest > 1.05, `stretch ${widest}`)
    await page.waitForTimeout(600)
    const [thumb] = await middle(page, THUMB)
    assert.ok(Math.abs(thumb.x - (input.x + 16 + travel * 0.8)) < 3)
    assert.equal(await page.locator('input').inputValue(), '80')
    await page.mouse.up()
    await page.waitForTimeout(1000)
    assert.equal(await framesDuring(page, 300), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the number comes out while dragging and with the keyboard', async () => {
  const { page, close, input } = await open({ settings: { bubble: true, unit: '%' } })
  try {
    const above = async () => {
      const [[thumb], [bubble]] = [await middle(page, THUMB), await middle(page, '.remco-gooey-slider__bubble')]
      return thumb.y - bubble.y
    }
    assert.ok(Math.abs(await above()) < 1)
    await page.mouse.move(input.x + input.width / 2, input.y + input.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(700)
    assert.ok(await above() > 40, String(await above()))
    assert.equal(await page.locator('.remco-gooey-slider__bubble').innerText(), '50%')
    await page.mouse.up()
    await page.waitForTimeout(700)
    assert.ok(Math.abs(await above()) < 1)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(700)
    assert.ok(await above() > 40)
    assert.equal(await page.locator('.remco-gooey-slider__bubble').innerText(), '51%')
  } finally { await close() }
})

test('other limits, steps and dots', async () => {
  const { page, close } = await open({ settings: { min: 100, max: 200, modelValue: 150, dots: 3 } })
  try {
    const [thumb] = await middle(page, THUMB)
    const dots = await middle(page, '.remco-gooey-slider__dot')
    assert.equal(dots.length, 3)
    assert.ok(Math.abs(dots[1].x - thumb.x) < 1 && Math.abs(dots[1].y - thumb.y) < 1)
  } finally { await close() }
})

test('reduced motion: no stretching', async () => {
  const { page, close, input } = await open({ reducedMotion: true })
  try {
    await page.mouse.click(input.x + input.width * 0.9, input.y + input.height / 2)
    await page.waitForTimeout(60)
    const drop = (await drops(page)).at(-1)
    assert.ok(Math.abs(drop.width / drop.height - 1) < 0.01)
  } finally { await close() }
})
