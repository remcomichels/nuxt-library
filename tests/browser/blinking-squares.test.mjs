import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo in view, with helpers in the page to read the drawn squares. */
async function openSquares(options) {
  const item = await openItem('blinking-squares', options)
  const { page } = item
  try {
    await page.evaluate(() => {
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
      // Every pixel of the canvas is one square. Read it through a copy, so
      // Chrome doesn't warn about reading the real canvas often.
      window.squares = () => {
        const canvas = document.querySelector('.remco-blinking-squares canvas')
        const { width, height } = canvas
        const copy = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })
        copy.drawImage(canvas, 0, 0)
        return { width, height, data: [...copy.getImageData(0, 0, width, height).data] }
      }
      window.alphas = () => window.squares().data.filter((_, index) => index % 4 === 3)
      window.sum = () => window.alphas().reduce((total, alpha) => total + alpha, 0)
      document.querySelector('.remco-blinking-squares').scrollIntoView({ block: 'center' })
    })
    await page.waitForFunction(() => window.sum() > 0, null, { timeout: 3000 })
    return item
  } catch (error) {
    await item.close()
    throw error
  }
}

const framesDuring = (page, ms) => page.evaluate(async (wait) => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, wait))
  return window.frameCount - before
}, ms)

const set = (page, settings) => page.evaluate(value => window.remco.set(value), settings)
const until = (page, check, value) => page.waitForFunction(check, value, { timeout: 3000 })
/** Only light from the pointer: nothing blinks and the grid itself is invisible. */
const DARK = { speed: 0, amount: 0, base: 0, fade: 0, opacity: 1 }

/** Opens with a faint grid, then makes it dark, so there is something to wait for first. */
async function openDark(settings = {}, options = {}) {
  const item = await openSquares({ ...options, settings: { ...DARK, base: 0.5 } })
  await set(item.page, { ...DARK, ...settings })
  await until(item.page, () => window.sum() === 0)
  // The frame that finds nothing left to do is the last one.
  await item.page.waitForFunction(() => {
    const settled = window.frameCount === window.lastCount
    window.lastCount = window.frameCount
    return settled
  }, null, { timeout: 3000, polling: 50 })
  return item
}

test('the content is in the server HTML and the squares are hidden from screen readers', async () => {
  const html = await renderOnServer('blinking-squares')
  assert.match(html, /<h2[^>]*>[^<]+/)
  assert.match(html, /aria-hidden="true"[^>]*>\s*<canvas/)
})

test('squares light up and fade while in view, and the loop stops off-screen', async () => {
  const { page, errors, close } = await openSquares()
  try {
    const before = await page.evaluate(() => { window.first = window.alphas(); return window.first.length })
    assert.ok(before > 500)
    await until(page, () => {
      const now = window.alphas()
      return now.some((alpha, i) => alpha > window.first[i] + 5) && now.some((alpha, i) => alpha < window.first[i] - 5)
    })
    await page.evaluate(() => scrollTo(0, 0))
    await page.evaluate(() => { document.querySelector('main').style.marginTop = '300vh' })
    await until(page, () => document.querySelector('main').getBoundingClientRect().top > innerHeight)
    await page.waitForTimeout(150)
    assert.equal(await framesDuring(page, 200), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the canvas covers the content, sits behind it and follows its size', async () => {
  const { page, close } = await openSquares()
  try {
    const covers = () => {
      const root = document.querySelector('.remco-blinking-squares').getBoundingClientRect()
      const canvas = document.querySelector('.remco-blinking-squares canvas').getBoundingClientRect()
      return canvas.left <= root.left && canvas.top <= root.top && canvas.right >= root.right && canvas.bottom >= root.bottom
    }
    assert.equal(await page.evaluate(covers), true)
    const onTop = await page.evaluate(() => {
      const heading = document.querySelector('.remco-blinking-squares h2')
      const box = heading.getBoundingClientRect()
      return heading.contains(document.elementFromPoint(box.left + 20, box.top + 20))
    })
    assert.equal(onTop, true)
    const rows = await page.evaluate(() => window.squares().height)
    await page.evaluate(() => { document.querySelector('.remco-blinking-squares').style.height = '1100px' })
    await until(page, before => window.squares().height > before, rows)
    assert.equal(await page.evaluate(covers), true)
    await page.setViewportSize({ width: 390, height: 844 })
    await until(page, () => window.squares().width < 100)
    assert.equal(await page.evaluate(covers), true)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  } finally { await close() }
})

test('the pointer leaves light behind that fades, also over the content', async () => {
  const { page, close } = await openDark({ trail: 0.3 })
  try {
    assert.equal(await framesDuring(page, 150), 0, 'no frames when nothing changes')
    // On top of the heading: the canvas itself never receives the pointer.
    const box = await page.locator('.remco-blinking-squares h2').boundingBox()
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.mouse.move(box.x + 60, box.y + 30)
    await until(page, () => window.sum() > 500)
    await until(page, () => window.sum() === 0)
    await page.waitForTimeout(100)
    assert.equal(await framesDuring(page, 150), 0, 'the loop stops when the trail is gone')

    await set(page, { ...DARK, pointerRadius: 0 })
    await page.mouse.move(box.x + 100, box.y + 60)
    await page.waitForTimeout(150)
    assert.equal(await page.evaluate(() => window.sum()), 0, 'a radius of 0 turns it off')
  } finally { await close() }
})

test('shaking the pointer never makes a square flash', async () => {
  const { page, close } = await openDark({ trail: 0 })
  try {
    // Follow one square next to the pointer while it jumps away and back quickly.
    const box = await page.locator('.remco-blinking-squares').boundingBox()
    const x = box.x + 200
    const y = box.y + 200
    await page.mouse.move(x, y)
    await until(page, () => window.sum() > 500)
    await page.waitForTimeout(150)
    await page.evaluate(([px, py]) => {
      const canvas = document.querySelector('.remco-blinking-squares canvas')
      const rect = canvas.getBoundingClientRect()
      const index = Math.floor((py - rect.top) / rect.height * canvas.height) * canvas.width
        + Math.floor((px - rect.left) / rect.width * canvas.width)
      window.peak = 0
      window.drops = 0
      window.timer = setInterval(() => {
        const alpha = window.alphas()[index]
        if (alpha < window.peak * 0.9) { window.drops++; window.peak = alpha }
        window.peak = Math.max(window.peak, alpha)
      }, 16)
    }, [x, y])
    for (let i = 0; i < 6; i++) {
      await page.mouse.move(x + 500, y)
      await page.waitForTimeout(50)
      await page.mouse.move(x, y)
      await page.waitForTimeout(50)
    }
    assert.ok(await page.evaluate(() => window.peak) > 50)
    assert.equal(await page.evaluate(() => window.drops), 0)
  } finally { await close() }
})

test('a tap lights up squares too, in the colour of the pointer', async () => {
  const { page, close } = await openDark({ pointerColor: '#00ff00' }, { touch: true, width: 390, height: 844 })
  try {
    const box = await page.locator('.remco-blinking-squares').boundingBox()
    await page.touchscreen.tap(box.x + 150, box.y + 200)
    await until(page, () => window.sum() > 500)
    const { data } = await page.evaluate(() => window.squares())
    const total = channel => data.reduce((sum, value, index) => sum + (index % 4 === channel ? value : 0), 0)
    assert.ok(total(1) > 500 && total(0) === 0 && total(2) === 0)
  } finally { await close() }
})

test('settings respond live', async () => {
  const still = { speed: 0, amount: 0, base: 1, fade: 0, opacity: 1, color: '#ff0000' }
  const { page, errors, close } = await openSquares({ settings: still })
  try {
    await until(page, () => window.squares().data.slice(0, 4).join() === '255,0,0,255')
    await set(page, { ...still, color: 'rgb(0 0 255)' })
    await until(page, () => window.squares().data.slice(0, 4).join() === '0,0,255,255')
    await set(page, { ...still, opacity: 0.5 })
    await until(page, () => Math.abs(window.alphas()[0] - 128) < 2)
    await set(page, { ...still, fade: 1 })
    await until(page, () => window.alphas()[0] < 10 && Math.max(...window.alphas()) > 240)
    const columns = await page.evaluate(() => window.squares().width)
    await set(page, { ...still, size: 20, gap: 20 })
    await until(page, before => window.squares().width < before / 2, columns)
    await set(page, { ...still, base: 0, amount: 0 })
    await until(page, () => window.sum() === 0)
    await set(page, { ...still, base: 0, amount: 1 })
    await until(page, () => window.sum() > 1000)

    // The colour of the page's text, also when a theme switch changes it.
    await set(page, { ...still, color: '' })
    await page.evaluate(() => { document.querySelector('.remco-blinking-squares').style.color = '#00ff00' })
    await until(page, () => window.squares().data.slice(0, 4).join() === '0,255,0,255')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('reduced motion: a still pattern, also when it is switched on halfway', async () => {
  const { page, close } = await openSquares({ reducedMotion: true })
  const still = async () => {
    const before = await page.evaluate(() => window.alphas().join())
    const box = await page.locator('.remco-blinking-squares').boundingBox()
    await page.mouse.move(box.x + 100, box.y + 100)
    await page.mouse.move(box.x + 200, box.y + 200)
    assert.equal(await framesDuring(page, 200), 0)
    assert.equal(await page.evaluate(() => window.alphas().join()), before)
    assert.ok(await page.evaluate(() => new Set(window.alphas()).size) > 10, 'some squares are lit')
  }
  try {
    await still()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await until(page, () => window.frameCount > 5)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(150)
    await still()
  } finally { await close() }
})

test('without a canvas context the content still works', async () => {
  const { page, errors, close } = await openSquares()
  try {
    await page.evaluate(() => window.remco.show(false))
    await page.evaluate(() => {
      HTMLCanvasElement.prototype.getContext = () => null
      window.remco.show(true)
    })
    assert.ok(await page.locator('.remco-blinking-squares h2').isVisible())
    await page.locator('.remco-blinking-squares').hover()
    assert.equal(await framesDuring(page, 150), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('unmounting leaves nothing running', async () => {
  const { page, errors, close } = await openSquares()
  try {
    await page.locator('.remco-blinking-squares').hover()
    await page.evaluate(() => window.remco.show(false))
    await until(page, () => !document.querySelector('.remco-blinking-squares'))
    await page.mouse.move(300, 300)
    await page.setViewportSize({ width: 1000, height: 700 })
    assert.equal(await framesDuring(page, 200), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})
