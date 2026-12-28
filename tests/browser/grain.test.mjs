import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo in the middle of the screen, with the grain faded in. */
async function openGrain(options) {
  const item = await openItem('grain', options)
  try {
    await item.page.locator('.stage').evaluate(el => el.scrollIntoView({ block: 'center' }))
    await item.page.waitForFunction(() => {
      const layer = document.querySelector('.remco-grain__layer')
      return layer?.style.opacity > 0 && getComputedStyle(layer).opacity === layer.style.opacity
    }, null, { timeout: 4000 })
    return item
  } catch (error) {
    await item.close()
    throw error
  }
}

const style = (page, selector, property) => page.locator(selector).evaluate((el, name) => getComputedStyle(el)[name], property)
const noise = '.remco-grain__noise'
const layer = '.remco-grain__layer'

/** How much neighbouring pixels differ in a small, almost flat part of the picture. */
async function roughness(page) {
  const box = await page.locator('.stage').boundingBox()
  const shot = await page.screenshot({ clip: { x: Math.round(box.x + box.width * 0.88), y: Math.round(box.y + box.height * 0.3), width: 60, height: 60 } })
  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob())
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    let sum = 0
    for (let i = 8; i < data.length; i += 4) sum += Math.abs(data[i] - data[i - 8])
    return sum / (data.length / 4)
  }, shot.toString('base64'))
}

test('the content is in the server HTML, and the grain is hidden from screen readers', async () => {
  const html = await renderOnServer('grain')
  assert.match(html, /class="art"/)
  assert.match(html, /<div class="remco-grain__layer[^>]*aria-hidden="true"/)
})

test('the grain stands still, unless you ask for more', async () => {
  const { page, close } = await openGrain()
  try {
    assert.equal(await style(page, noise, 'animationName'), 'none')
    assert.equal(await page.locator(noise).evaluate(el => el.getAnimations().length), 0)
  } finally { await close() }
})

test('the grain is visible, moves without a frame loop and rests off-screen', async () => {
  const { page, errors, close } = await openGrain({ settings: { fps: 12 } })
  try {
    const grainy = await roughness(page)
    await page.evaluate(() => window.remco.set({ opacity: 0, fps: 12 }))
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.remco-grain__layer')).opacity === '0')
    const clean = await roughness(page)
    assert.ok(grainy > clean + 1, `with grain ${grainy}, without ${clean}`)

    await page.evaluate(() => {
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
      window.transforms = new Set()
      window.timer = setInterval(() => window.transforms.add(getComputedStyle(document.querySelector('.remco-grain__noise')).transform), 20)
    })
    await page.waitForFunction(() => window.transforms.size >= 3, null, { polling: 50, timeout: 3000 })
    assert.equal(await page.evaluate(() => { clearInterval(window.timer); return window.frameCount }), 0)

    const drawn = () => document.querySelector('.remco-grain__noise').checkVisibility({ contentVisibilityAuto: true })
    assert.equal(await page.evaluate(drawn), true)
    await page.evaluate(() => {
      document.querySelector('main').style.marginTop = '6000px'
      scrollTo(0, 0)
    })
    await page.waitForFunction(() => !document.querySelector('.remco-grain__noise').checkVisibility({ contentVisibilityAuto: true }), null, { timeout: 2000 })
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the tile repeats without a seam and is as light as it is dark', async () => {
  const { page, close } = await openGrain()
  try {
    const { seam, inside, balance } = await page.evaluate(async () => {
      const url = getComputedStyle(document.querySelector('.remco-grain__noise')).backgroundImage.slice(5, -2)
      const bitmap = await createImageBitmap(await (await fetch(url)).blob())
      const { width, height } = bitmap
      const context = new OffscreenCanvas(width, height).getContext('2d')
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)
      const value = (x, y) => {
        const i = (y * width + x) * 4
        return data[i + 3] * (data[i] > 127 ? 1 : -1)
      }
      const step = (a, b) => {
        let sum = 0
        for (let y = 0; y < height; y++) sum += Math.abs(value(a, y) - value(b, y))
        return sum / height
      }
      let sum = 0
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) sum += value(x, y)
      return { seam: step(width - 1, 0), inside: step(99, 100), balance: sum / (width * height) }
    })
    assert.ok(Math.abs(seam / inside - 1) < 0.35, `${seam} at the edge, ${inside} inside`)
    assert.ok(Math.abs(balance) < 3, `${balance}`)
  } finally { await close() }
})

test('settings respond live', async () => {
  const { page, errors, close } = await openGrain({ settings: { size: 1, fps: 10 } })
  try {
    const mono = await style(page, noise, 'backgroundImage')
    const width = async () => parseFloat(await style(page, noise, 'backgroundSize'))
    const small = await width()
    await page.evaluate(() => window.remco.set({ size: 3, fps: 0, blendMode: 'overlay', opacity: 0.8, monochrome: false }))
    await page.waitForFunction(old => getComputedStyle(document.querySelector('.remco-grain__noise')).backgroundImage !== old, mono, { timeout: 3000 })
    assert.equal(await width(), small * 3)
    assert.equal(await style(page, noise, 'animationName'), 'none')
    assert.equal(await style(page, layer, 'mixBlendMode'), 'overlay')
    assert.equal(await page.locator(layer).evaluate(el => el.style.opacity), '0.8')
    // Very fine grain still gets whole screen pixels (this screen has 2 per px).
    await page.evaluate(() => window.remco.set({ size: 0.7 }))
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.remco-grain__noise')).backgroundSize) % 128 === 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('cover puts the grain over the whole screen, and clicks and text selection still work', async () => {
  const { page, close } = await openGrain({ settings: { cover: true } })
  try {
    const box = await page.locator(layer).boundingBox()
    assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 1440, 900])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440)
    await page.evaluate(() => {
      const extra = document.createElement('div')
      extra.innerHTML = '<p id="words" style="position:fixed;top:0;left:0;margin:0">Select this sentence</p><button id="go" style="position:fixed;top:40px;left:0">Go</button>'
      document.body.append(extra)
      document.querySelector('#go').onclick = () => { window.clicked = true }
    })
    await page.mouse.click(12, 50)
    assert.equal(await page.evaluate(() => window.clicked), true)
    await page.mouse.dblclick(12, 12)
    assert.equal((await page.evaluate(() => String(getSelection()))).trim(), 'Select')
  } finally { await close() }
})

test('still with reduced motion, gone in print and with forced colours', async () => {
  const { page, close } = await openGrain({ reducedMotion: true, settings: { fps: 12 } })
  try {
    assert.equal(await style(page, noise, 'animationName'), 'none')
    assert.ok(await page.locator(layer).isVisible())
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    assert.notEqual(await style(page, noise, 'animationName'), 'none')
    await page.emulateMedia({ media: 'print' })
    assert.equal(await style(page, layer, 'display'), 'none')
    await page.emulateMedia({ media: 'screen', forcedColors: 'active' })
    assert.equal(await style(page, layer, 'display'), 'none')
  } finally { await close() }
})

test('without a canvas the content is simply clean', async () => {
  const { page, errors, close } = await openItem('grain')
  try {
    await page.evaluate(() => {
      window.remco.show(false)
      HTMLCanvasElement.prototype.getContext = () => null
    })
    await page.evaluate(() => { window.remco.set({ monochrome: false }); window.remco.show(true) })
    await page.waitForSelector('.stage')
    assert.equal(await style(page, layer, 'opacity'), '0')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('unmounting leaves no nodes, listeners or animations', async () => {
  const { page, errors, close } = await openGrain({ settings: { fps: 12 } })
  try {
    await page.evaluate(() => {
      window.removed = []
      const remove = window.removeEventListener.bind(window)
      window.removeEventListener = (type, ...rest) => { window.removed.push(type); remove(type, ...rest) }
      window.remco.show(false)
    })
    await page.waitForFunction(() => !document.querySelector('.remco-grain'))
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    assert.deepEqual(await page.evaluate(() => window.removed), ['resize'])
    await page.evaluate(() => window.dispatchEvent(new Event('resize')))
    assert.deepEqual(errors, [])
  } finally { await close() }
})
