import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const ROOT = '.remco-pixel-reveal'
const CANVAS = `${ROOT} canvas`
const TIMEOUT = { timeout: 4000 }

/** Opens the demo in one column, so all of it fits on the screen. Always closes it, and fails on any page error. */
async function withItem(options, run) {
  const item = await openItem('pixel-reveal', { width: 720, ...options })
  item.page.setDefaultTimeout(5000)
  try {
    await run(item.page)
    // Chrome warns about the tests themselves, which read the canvas often.
    assert.deepEqual(item.errors.filter(error => !error.includes('willReadFrequently')), [])
  } finally {
    await item.close()
  }
}

const picture = (width, height, content) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${content}</svg>`)}`
const RED = picture(600, 400, '<rect width="600" height="400" fill="red"/>')

const scrollToDemo = page => page.evaluate(() => document.querySelector('main').scrollIntoView())
const opacities = page => page.$$eval(`${ROOT} img`, all => all.map(el => getComputedStyle(el).opacity))
/** Only the plain images are left: no canvas, and all of them visible. */
const allPlain = page => page.waitForFunction(root => !document.querySelector(`${root} canvas`)
  && [...document.querySelectorAll(`${root} img`)].every(el => getComputedStyle(el).opacity === '1'), ROOT, TIMEOUT)
const isPlaying = page => page.waitForSelector(CANVAS, { state: 'attached' })

/** Waits until part of the first canvas is drawn, and tells which part: x and y from 0 to 1. */
const drawnPart = page => page.waitForFunction((selector) => {
  const canvas = document.querySelector(selector)
  if (!canvas?.width) return
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  let count = 0
  let sumX = 0
  let sumY = 0
  let distance = 0
  let total = 0
  for (let y = 4; y < canvas.height; y += 8) {
    for (let x = 4; x < canvas.width; x += 8) {
      total++
      if (data[(y * canvas.width + x) * 4 + 3] === 0) continue
      count++
      sumX += x / canvas.width
      sumY += y / canvas.height
      distance += Math.hypot(x / canvas.width - 0.5, y / canvas.height - 0.5)
    }
  }
  const part = count / total
  return part > 0.03 && part < 0.6 && { x: sumX / count, y: sumY / count, distance: distance / count }
}, CANVAS, { polling: 'raf', ...TIMEOUT }).then(handle => handle.jsonValue())

/** Number of colours in the first canvas: large blocks give few, the sharp image many. */
const countColors = page => page.$eval(CANVAS, (canvas) => {
  if (!canvas.width) return 0
  return new Set(new Uint32Array(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.buffer)).size
})

test('the server HTML has the real images, and they are visible without JavaScript', async () => {
  const html = await renderOnServer('pixel-reveal')
  assert.equal(html.match(/<img[^>]*src="data:image[^>]*alt="[^"]+/g).length, 4)
  assert.doesNotMatch(html.replace(/src="[^"]*"/g, ''), /<canvas|opacity/)
})

test('it waits for the start line, then draws blocks and leaves only the plain image', () =>
  withItem({ settings: { duration: 0.8, start: 50 } }, async (page) => {
    const topAt = part => page.evaluate((part) => {
      scrollTo(0, document.querySelector('main').getBoundingClientRect().top + scrollY - innerHeight * part)
    }, part)
    const heights = () => page.$$eval(ROOT, all => all.map(el => el.offsetHeight))
    const before = await heights()
    assert.deepEqual(await opacities(page), ['0', '0', '0', '0'])
    await topAt(0.6)
    await page.waitForTimeout(250)
    assert.equal(await page.$(CANVAS), null)

    await topAt(0.4)
    await isPlaying(page)
    assert.equal((await opacities(page))[0], '0')
    assert.deepEqual(await page.$eval(CANVAS, el => [el.getAttribute('aria-hidden'), getComputedStyle(el).pointerEvents]), ['true', 'none'])
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await allPlain(page)
    assert.deepEqual(await heights(), before)
  }))

test('sweep follows its direction, center starts in the middle, random everywhere', () =>
  withItem({ settings: { pattern: 'sweep', direction: 'right', duration: 3 } }, async (page) => {
    /** A fresh start, so no canvas of the previous pattern is measured. */
    const start = async (settings) => {
      await page.evaluate(() => remco.show(false))
      await page.waitForSelector(ROOT, { state: 'detached' })
      await page.evaluate((settings) => {
        remco.set({ duration: 3, ...settings })
        remco.show(true)
      }, settings)
      return drawnPart(page)
    }
    await scrollToDemo(page)
    assert.ok((await start({ pattern: 'sweep', direction: 'right' })).x < 0.35)
    assert.ok((await start({ pattern: 'sweep', direction: 'up' })).y > 0.65)
    const center = await start({ pattern: 'center' })
    const random = await start({ pattern: 'random' })
    assert.ok(center.distance < random.distance - 0.1, `${center.distance} < ${random.distance}`)
  }))

test('sharpen covers the image at once with large pixels that get smaller', () =>
  withItem({ settings: { pattern: 'sharpen', duration: 1.5, size: 80 } }, async (page) => {
    await scrollToDemo(page)
    await isPlaying(page)
    await page.waitForFunction(selector => document.querySelector(selector).width > 300, CANVAS)
    const first = await countColors(page)
    assert.ok(first > 10 && first < 2000, `${first} colours`)
    await page.waitForFunction(({ selector, first }) => {
      const canvas = document.querySelector(selector)
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      return new Set(new Uint32Array(data.buffer)).size > first * 2
    }, { selector: CANVAS, first }, TIMEOUT)
  }))

test('the blocks can be as small as 4px', () => {
  const ramp = '<linearGradient id="a"><stop/><stop offset="1" stop-color="#fff"/></linearGradient><rect width="600" height="400" fill="url(#a)"/>'
  return withItem({ settings: { pattern: 'sharpen', duration: 5, size: 4, src: picture(600, 400, ramp), style: 'width: 400px; height: 300px' } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForFunction(selector => document.querySelector(selector)?.width === 800, CANVAS, TIMEOUT)
    const blocks = await page.$eval(CANVAS, (canvas) => {
      const row = new Uint32Array(canvas.getContext('2d').getImageData(0, 100, 800, 1).data.buffer)
      return row.filter((color, x) => color !== row[x - 1]).length
    })
    assert.ok(blocks > 90 && blocks <= 100, `${blocks} blocks next to each other`)
  })
})

test('the example switches between large and small pixels, and plays again', () =>
  withItem({ settings: undefined }, async (page) => {
    await scrollToDemo(page)
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await allPlain(page)
    await page.click('button:text("Small pixels")')
    await isPlaying(page)
    assert.equal(await page.getAttribute('button:text("Small pixels")', 'aria-pressed'), 'true')
    await allPlain(page)
  }))

test('blocks can have a colour before they show the image', () =>
  withItem({ settings: { color: '#00ff00', src: RED, duration: 3 } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForFunction((selector) => {
      const canvas = document.querySelector(selector)
      if (!canvas?.width) return false
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      let green = false
      let red = false
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] !== 255) continue
        if (data[i + 1] === 255) green = true
        else if (data[i] > 250) red = true
      }
      return green && red
    }, CANVAS, TIMEOUT)
  }))

test('a changed setting, another image and play() show the reveal again', () =>
  withItem({ settings: { duration: 0.1, start: 100 } }, async (page) => {
    await scrollToDemo(page)
    await allPlain(page)
    await page.evaluate(() => remco.set({ duration: 0.4 }))
    await isPlaying(page)
    await allPlain(page)
    await page.evaluate(src => remco.set({ duration: 0.4, src }), RED)
    await isPlaying(page)
    await allPlain(page)
    await page.evaluate(() => document.querySelector('main button').click())
    await isPlaying(page)
    await allPlain(page)
  }))

test('the canvas follows a new size while it plays', () =>
  withItem({ settings: { pattern: 'sharpen', duration: 5 } }, async (page) => {
    await scrollToDemo(page)
    const fits = () => page.waitForFunction((selector) => {
      const canvas = document.querySelector(selector)
      return canvas && Math.abs(canvas.width - canvas.parentElement.clientWidth * 2) <= 2
    }, CANVAS, TIMEOUT)
    await fits()
    await page.setViewportSize({ width: 500, height: 900 })
    await fits()
  }))

test('an image that is cropped by CSS is drawn in the same place', () =>
  withItem({ settings: {
    pattern: 'sharpen',
    duration: 4,
    src: picture(1200, 400, '<rect width="1200" height="400" fill="red"/><rect x="400" width="400" height="400" fill="blue"/>'),
    style: 'width: 300px; height: 300px',
  } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForFunction((selector) => {
      const canvas = document.querySelector(selector)
      if (canvas?.width !== 600 || canvas.height !== 600) return false
      const { data } = canvas.getContext('2d').getImageData(0, 0, 600, 600)
      // Only the blue middle part is inside the square.
      return data[4 * 610 + 2] === 255 && data[4 * (600 * 599 - 10) + 2] === 255
    }, CANVAS, TIMEOUT)
  }))

test('an image from another website works too', () =>
  withItem({}, async (page) => {
    await page.route('https://images.example/*', route => route.fulfill({ contentType: 'image/svg+xml', body: decodeURIComponent(RED.split(',')[1]) }))
    await page.evaluate(() => remco.set({ src: 'https://images.example/photo.svg', duration: 0.3 }))
    await scrollToDemo(page)
    await isPlaying(page)
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await allPlain(page)
  }))

test('an image that fails shows its alt text', () =>
  withItem({ settings: { src: 'data:image/png;base64,bm90IGFuIGltYWdl', duration: 5 } }, async (page) => {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await allPlain(page)
  }))

test('without a canvas the plain image is shown', () =>
  withItem({ settings: { duration: 5 } }, async (page) => {
    await page.evaluate(() => { HTMLCanvasElement.prototype.getContext = () => null })
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await allPlain(page)
  }))

test('scrolling away ends the reveal', () =>
  withItem({ settings: { duration: 10 } }, async (page) => {
    await scrollToDemo(page)
    await isPlaying(page)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForSelector(CANVAS, { state: 'detached' })
  }))

test('reduced motion shows the plain images, also when it is switched on later', async () => {
  await withItem({ reducedMotion: true }, async (page) => {
    assert.deepEqual(await opacities(page), ['1', '1', '1', '1'])
    await scrollToDemo(page)
    await page.waitForTimeout(150)
    assert.equal(await page.$(CANVAS), null)
  })
  await withItem({ settings: { duration: 10 } }, async (page) => {
    await scrollToDemo(page)
    await isPlaying(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await allPlain(page)
  })
})

test('unmounting halfway leaves no frames running', () =>
  withItem({ settings: { duration: 10 } }, async (page) => {
    await scrollToDemo(page)
    await isPlaying(page)
    await page.evaluate(() => {
      const request = window.requestAnimationFrame
      window.requestAnimationFrame = (callback) => {
        window.requested = (window.requested ?? 0) + 1
        return request(callback)
      }
    })
    await page.waitForFunction(() => window.requested > 2)
    await page.evaluate(() => remco.show(false))
    await page.waitForSelector(ROOT, { state: 'detached' })
    const requested = await page.evaluate(() => window.requested)
    await page.waitForTimeout(150)
    assert.equal(await page.evaluate(() => window.requested), requested)
  }))
