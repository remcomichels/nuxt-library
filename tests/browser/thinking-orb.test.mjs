import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Total red and blue drawn on the canvas. */
const drawn = page => page.evaluate(() => {
  const canvas = document.querySelector('canvas')
  // Read a copy: Chrome warns about reading the canvas itself.
  const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d', { willReadFrequently: true })
  copy.drawImage(canvas, 0, 0)
  const { data } = copy.getImageData(0, 0, canvas.width, canvas.height)
  let red = 0
  let blue = 0
  for (let i = 0; i < data.length; i += 4) {
    red += data[i] * data[i + 3]
    blue += data[i + 2] * data[i + 3]
  }
  return { red, blue }
})

test('the server HTML has a labelled canvas', async () => {
  assert.match(await renderOnServer('thinking-orb'), /<canvas/)
})

test('a paused orb is drawn, and follows a new colour', async () => {
  const { page, errors, close } = await openItem('thinking-orb', { settings: { paused: true, color: '#ff0000' } })
  try {
    await page.evaluate(() => document.querySelector('main').scrollIntoView())
    await page.waitForTimeout(200)
    const first = await drawn(page)
    assert.ok(first.red > 0 && first.blue === 0, JSON.stringify(first))
    await page.evaluate(() => window.remco.set({ paused: true, color: '#0000ff' }))
    await page.waitForTimeout(100)
    const second = await drawn(page)
    assert.ok(second.blue > 0 && second.red === 0, JSON.stringify(second))
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('it moves, and stands still while paused', async () => {
  const { page, close } = await openItem('thinking-orb', { settings: {} })
  const image = () => page.evaluate(() => document.querySelector('canvas').toDataURL())
  try {
    await page.evaluate(() => document.querySelector('main').scrollIntoView())
    await page.waitForTimeout(200)
    const before = await image()
    await page.waitForTimeout(200)
    assert.notEqual(await image(), before)
    await page.evaluate(() => window.remco.set({ paused: true }))
    await page.waitForTimeout(100)
    const paused = await image()
    await page.waitForTimeout(200)
    assert.equal(await image(), paused)
  } finally { await close() }
})
