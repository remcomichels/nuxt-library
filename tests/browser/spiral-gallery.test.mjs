import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { linkedCovers } from './linkedCovers.mjs'

// In the order of _shared/demoCovers.
const COVERS = ['low-tide', 'rooms', 'paper-moon', 'field-notes', 'soft-landing', 'static', 'slow-machine', 'north-side', 'garden-wall', 'echo', 'harbour', 'weather']

/** Opens the demo in the middle of the screen, standing still, with all covers loaded. */
async function openSpiral(settings = {}, options = {}) {
  const item = await openItem('spiral-gallery', { width: 1000, height: 800, settings: { images: linkedCovers, speed: 0, ...settings }, ...options })
  const { page } = item
  try {
    await page.evaluate(() => document.querySelector('.remco-spiral-gallery').scrollIntoView({ block: 'center' }))
    await page.waitForSelector('.remco-spiral-gallery.is-ready')
    await page.waitForTimeout(1200)
    const box = await page.locator('.remco-spiral-gallery').boundingBox()
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    /** The cover at this distance from the middle, in % of the height of the gallery. */
    const coverAt = async (x, y) => {
      await page.evaluate(() => { location.hash = '#nothing' })
      await page.mouse.click(middle.x + x * box.height / 100, middle.y + y * box.height / 100)
      return page.evaluate(() => location.hash.slice(1))
    }
    /** Drags sideways by this many cards of the default size, and waits until it stands still. */
    const drag = async (cards) => {
      const px = cards * Math.min(box.width, box.height) * 0.34 * 1.08
      const from = middle.x - px / 2
      await page.mouse.move(from, middle.y)
      await page.mouse.down()
      await page.mouse.move(from + Math.sign(px) * 7, middle.y)
      await page.mouse.move(from + Math.sign(px) * 7 + px, middle.y, { steps: 8 })
      // Resting before letting go, so it doesn't glide on.
      await page.waitForTimeout(250)
      await page.mouse.up()
      await page.waitForTimeout(300)
    }
    return { ...item, box, coverAt, drag }
  } catch (error) {
    await item.close()
    throw error
  }
}

/** How wide the drawing is in the top and bottom fifth of the gallery, in px. */
const widths = page => page.evaluate(async () => {
  const canvas = document.querySelector('.remco-spiral-gallery canvas')
  const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height })
  const context = copy.getContext('2d', { willReadFrequently: true })
  // Draws again, and copies it in the same frame: later the browser has thrown the drawing away.
  canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 1, clientY: 1 }))
  await new Promise(resolve => requestAnimationFrame(resolve))
  context.drawImage(canvas, 0, 0)
  const part = Math.round(canvas.height / 5)
  return [0, canvas.height - part].map((top) => {
    const { data } = context.getImageData(0, top, canvas.width, part)
    let [least, most] = [canvas.width, 0]
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] < 128) continue
      const x = (index - 3) / 4 % canvas.width
      least = Math.min(least, x)
      most = Math.max(most, x)
    }
    return most - least
  })
})

test('the pictures are in the server HTML', async () => {
  const html = await renderOnServer('spiral-gallery')
  assert.equal(html.match(/<img /g).length, 12)
  assert.match(html, /alt="Low Tide: /)
})

test('the first cover is in the middle, with its neighbours beside it on the slope', async () => {
  const { page, errors, close, coverAt } = await openSpiral()
  try {
    assert.equal(await coverAt(0, 0), 'low-tide')
    // Down to the right, up to the left.
    assert.equal(await coverAt(30, 9), 'rooms')
    assert.equal(await coverAt(-30, -9), 'weather')
    // Eight and a half covers make one turn. The next turn is below the first.
    await page.evaluate(() => window.remco.set({ images: window.__settings.images, speed: 0, rise: 42 }))
    await page.waitForTimeout(300)
    assert.ok(['garden-wall', 'echo'].includes(await coverAt(0, 42)))
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('dragging goes on past the last picture, both ways', async () => {
  const { errors, close, coverAt, drag } = await openSpiral()
  try {
    await drag(-1)
    assert.equal(await coverAt(0, 0), 'rooms')
    for (let i = 0; i < 6; i++) await drag(-2)
    assert.equal(await coverAt(0, 0), 'rooms', 'twelve covers further is the same one')
    for (let i = 0; i < 7; i++) await drag(2)
    assert.equal(await coverAt(0, 0), 'weather', 'before the first comes the last')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('it moves up by itself, and down with a negative speed', async () => {
  const { page, errors, close, coverAt } = await openSpiral()
  try {
    for (const [speed, expected] of [[4, ['rooms', 'paper-moon', 'field-notes', 'soft-landing', 'static', 'slow-machine']], [-4, ['north-side', 'garden-wall', 'echo', 'harbour', 'weather']]]) {
      await page.evaluate(() => window.remco.show(false))
      await page.mouse.move(2, 2)
      await page.evaluate((value) => { window.remco.set({ images: window.__settings.images, speed: value }); window.remco.show(true) }, speed)
      await page.waitForTimeout(700)
      await page.evaluate(() => window.remco.set({ images: window.__settings.images, speed: 0 }))
      await page.waitForTimeout(500)
      assert.ok(expected.includes(await coverAt(0, 0)), `speed ${speed}`)
    }
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('taper makes one end narrower', async () => {
  const { page, errors, close } = await openSpiral({ tilt: 0, rise: 30, cardSize: 18 })
  try {
    const [top, bottom] = await widths(page)
    assert.ok(top > 100 && Math.abs(top - bottom) < top * 0.15, `straight: ${top} and ${bottom}`)
    for (const taper of [0.6, -0.6]) {
      await page.evaluate(value => window.remco.set({ images: window.__settings.images, speed: 0, tilt: 0, rise: 30, cardSize: 18, taper: value }), taper)
      await page.waitForTimeout(400)
      const [above, below] = await widths(page)
      const [narrow, wide] = taper > 0 ? [above, below] : [below, above]
      assert.ok(narrow > 50 && narrow < wide * 0.6, `taper ${taper}: ${above} and ${below}`)
    }
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the arrow keys and Tab bring pictures to the front', async () => {
  const { page, errors, close, coverAt } = await openSpiral()
  try {
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(1500)
    assert.equal(await coverAt(0, 0), 'paper-moon')
    await page.locator('.remco-spiral-gallery a').nth(10).focus()
    await page.keyboard.press('Tab')
    await page.waitForTimeout(1500)
    assert.equal(await coverAt(0, 0), 'weather')
    assert.deepEqual(errors, [])
  } finally { await close() }
})
