import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo with the globe in the middle of the screen. The labels show how far it has turned. */
async function openGlobe({ settings = {}, prepare, ready = true, ...options } = {}) {
  const item = await openItem('globe', { settings: { speed: 0, ...settings }, ...options })
  const { page } = item
  try {
    await page.evaluate(() => {
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
    })
    if (prepare) await page.evaluate(prepare)
    await page.evaluate(() => document.querySelector('.remco-globe').scrollIntoView({ block: 'center' }))
    if (ready) await page.waitForSelector('.remco-globe--ready canvas', { timeout: 5000 })
    return item
  } catch (error) {
    await item.close()
    throw error
  }
}

/** Where the first label is, in px from the left and top of the globe. */
const place = page => page.evaluate(() => {
  const [x, y] = document.querySelector('.remco-globe__label').style.transform.match(/-?[\d.]+(?=px)/g).map(Number)
  return { x, y }
})

/** Resolves once no frames are asked for any more. */
const settled = page => page.waitForFunction(() => {
  const same = window.frameCount === window.previousCount
  window.previousCount = window.frameCount
  return same
}, null, { polling: 120, timeout: 6000 })

const movedFrom = (page, x) => page.waitForFunction((from) => {
  const now = Number(document.querySelector('.remco-globe__label').style.transform.match(/-?[\d.]+(?=px)/)[0])
  return Math.abs(now - from) > 3
}, x, { timeout: 4000 })

const framesDuring = (page, ms) => page.evaluate(async (wait) => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, wait))
  return window.frameCount - before
}, ms)

const middle = async (page) => {
  const box = await page.locator('.remco-globe').boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width }
}

/** Average colour of the globe as you see it. */
async function averageColour(page) {
  const { x, y, width } = await middle(page)
  const size = width * 0.4
  const png = await page.screenshot({ clip: { x: x - size / 2, y: y - size / 2, width: size, height: size } })
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(data)).blob())
    const context = new OffscreenCanvas(1, 1).getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, 1, 1)
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
    return { red, green, blue }
  }, `data:image/png;base64,${png.toString('base64')}`)
}

test('the server HTML has a named globe and the captions, before any JavaScript', async () => {
  const html = await renderOnServer('globe')
  assert.match(html, /role="img"/)
  assert.match(html, /aria-label="[^"]*Amsterdam[^"]*"/)
  assert.match(html, /remco-globe__fallback/)
  assert.doesNotMatch(html, /remco-globe--ready|<canvas/)
})

test('it turns by itself and stops off-screen', async () => {
  const { page, errors, close } = await openGlobe({ settings: { speed: 30 } })
  try {
    await movedFrom(page, (await place(page)).x)
    await page.evaluate(() => scrollTo(0, 0))
    await settled(page)
    assert.equal(await framesDuring(page, 200), 0, 'no frames off-screen')
    await page.evaluate(() => document.querySelector('.remco-globe').scrollIntoView({ block: 'center' }))
    await movedFrom(page, (await place(page)).x)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('a drag turns it, a throw keeps going, and then the loop stops', async () => {
  const { page, close } = await openGlobe({ settings: { smoothing: 0, inertia: 1 } })
  try {
    const before = await place(page)
    const { x, y } = await middle(page)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 50, y, { steps: 6 })
    await movedFrom(page, before.x)
    const held = await place(page)
    assert.ok(held.x > before.x, 'follows the pointer to the right')
    await page.mouse.move(x + 90, y, { steps: 4 })
    await page.mouse.up()
    const released = await place(page)
    await settled(page)
    const after = await place(page)
    assert.ok(after.x !== released.x, 'keeps turning after the throw')
    assert.equal(await framesDuring(page, 200), 0)
  } finally { await close() }
})

test('the arrow keys turn it', async () => {
  const { page, close } = await openGlobe({ reducedMotion: true })
  try {
    const before = await place(page)
    await page.locator('.remco-globe').focus()
    await page.keyboard.press('ArrowRight')
    await movedFrom(page, before.x)
    assert.ok((await place(page)).x < before.x, 'shows what lies further to the right')
    await page.keyboard.press('ArrowLeft')
    assert.ok(Math.abs((await place(page)).x - before.x) < 1)
  } finally { await close() }
})

test('turnTo brings a place from the back to the front', async () => {
  const { page, close } = await openGlobe()
  try {
    const tokyo = page.locator('.remco-globe__label', { hasText: 'Tokyo' })
    assert.equal(await tokyo.evaluate(el => el.style.opacity), '0')
    await page.locator('.studio', { hasText: 'Tokyo' }).click()
    await page.waitForFunction(() => [...document.querySelectorAll('.remco-globe__label')]
      .some(label => label.textContent === 'Tokyo' && label.style.opacity === '1'), null, { timeout: 4000 })
  } finally { await close() }
})

test('settings respond without a new canvas', async () => {
  const { page, errors, close } = await openGlobe({ reducedMotion: true })
  try {
    await page.evaluate(() => { document.querySelector('.remco-globe canvas').marked = true })
    const before = await place(page)
    await page.evaluate(() => window.remco.set({ speed: 0, longitude: 40 }))
    await movedFrom(page, before.x)

    await page.evaluate(() => window.remco.set({ speed: 0, longitude: 40, color: '#ff0000', glowColor: '#ff0000', brightness: 8, dark: 0 }))
    await page.waitForTimeout(100)
    const red = await averageColour(page)
    assert.ok(red.red > red.blue + 60, JSON.stringify(red))
    await page.evaluate(() => window.remco.set({ speed: 0, longitude: 40, color: '#00f', glowColor: '#00f', brightness: 8, dark: 0 }))
    await page.waitForTimeout(100)
    const blue = await averageColour(page)
    assert.ok(blue.blue > blue.red + 60, JSON.stringify(blue))

    await page.evaluate(() => window.remco.set({ speed: 0, markers: [{ location: [0, 0], label: 'Null Island' }] }))
    await page.getByText('Null Island').waitFor({ state: 'attached', timeout: 2000 })
    assert.match(await page.locator('.remco-globe').getAttribute('aria-label'), /Null Island/)
    assert.ok(await page.evaluate(() => document.querySelector('.remco-globe canvas').marked))
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the canvas follows the size of the globe', async () => {
  const { page, close } = await openGlobe()
  try {
    await page.evaluate(() => { document.querySelector('.remco-globe').style.width = '300px' })
    await page.waitForFunction(() => document.querySelector('.remco-globe canvas').width === 600, null, { timeout: 2000 })
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling')
  } finally { await close() }
})

test('reduced motion: it stands still, but can be dragged', async () => {
  const { page, close } = await openGlobe({ reducedMotion: true, settings: { speed: 40 } })
  try {
    const before = await place(page)
    assert.equal(await framesDuring(page, 250), 0)
    assert.deepEqual(await place(page), before)
    const { x, y } = await middle(page)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 60, y, { steps: 3 })
    const dragged = await place(page)
    assert.ok(dragged.x > before.x + 5)
    await page.mouse.up()
    assert.equal(await framesDuring(page, 200), 0, 'no throw')
    assert.deepEqual(await place(page), dragged)

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await movedFrom(page, dragged.x)
  } finally { await close() }
})

test('a finger scrolls the page up and down, and turns the globe sideways', async () => {
  const { page, close } = await openGlobe({ touch: true, width: 390, height: 844 })
  try {
    const { x, y } = await middle(page)
    const client = await page.context().newCDPSession(page)
    const swipe = async (dx, dy) => {
      const touch = (type, step) => client.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * step / 8, y: y + dy * step / 8 }],
      })
      await touch('touchStart', 0)
      for (let step = 1; step <= 8; step++) await touch('touchMove', step)
      await touch('touchEnd', 8)
    }
    const before = await place(page)
    const scroll = await page.evaluate(() => scrollY)
    await swipe(80, 0)
    await movedFrom(page, before.x)
    assert.equal(await page.evaluate(() => scrollY), scroll)
    await swipe(0, -120)
    await page.waitForFunction(from => scrollY > from + 50, scroll, { timeout: 2000 })
  } finally { await close() }
})

test('without WebGL a drawn globe stays in its place', async () => {
  const { page, errors, close } = await openGlobe({
    ready: false,
    prepare: () => { HTMLCanvasElement.prototype.getContext = () => null },
  })
  try {
    await page.waitForTimeout(300)
    assert.equal(await page.locator('.remco-globe--ready').count(), 0)
    assert.equal(await page.locator('.remco-globe canvas').count(), 0)
    assert.equal(await page.locator('.remco-globe__fallback').evaluate(el => getComputedStyle(el).opacity), '1')
    assert.equal(await framesDuring(page, 200), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('a lost WebGL context shows the fallback and comes back', async () => {
  const { page, close } = await openGlobe()
  try {
    await page.evaluate(() => {
      window.lost = document.querySelector('.remco-globe canvas').getContext('webgl2').getExtension('WEBGL_lose_context')
      window.lost.loseContext()
    })
    await page.waitForFunction(() => !document.querySelector('.remco-globe--ready'), null, { timeout: 2000 })
    await page.evaluate(() => window.lost.restoreContext())
    await page.waitForSelector('.remco-globe--ready canvas', { timeout: 2000 })
    assert.equal(await page.locator('.remco-globe canvas').count(), 1)
  } finally { await close() }
})

test('a tilted globe does not stick out of its box', async () => {
  const { page, close } = await openGlobe({ settings: { tilt: 30 } })
  try {
    const { box, inner } = await page.evaluate(() => ({
      box: document.querySelector('.remco-globe').getBoundingClientRect().right,
      inner: document.querySelector('.remco-globe__sphere').getBoundingClientRect().right,
    }))
    assert.ok(inner <= box + 1, `${inner - box}px outside`)
  } finally { await close() }
})

test('unmounting mid-drag leaves nothing running', async () => {
  const { page, errors, close } = await openGlobe({ settings: { speed: 40 } })
  try {
    const styles = await page.evaluate(() => document.querySelectorAll('style').length)
    const { x, y } = await middle(page)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 40, y, { steps: 3 })
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-globe, canvas'))
    await page.mouse.move(x + 80, y)
    await page.mouse.up()
    assert.equal(await framesDuring(page, 200), 0)
    assert.ok(await page.evaluate(() => document.querySelectorAll('style').length) < styles, 'cobe removed its style element')
    assert.deepEqual(errors, [])
  } finally { await close() }
})
