import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const ROOT = '.remco-pixel-morph'
const COLORS = ['#ff0000', '#0000ff', '#00ff00']
const flat = (color, width = 600, height = 400) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/></svg>`)}`

/** Opens the demo with a red, a blue and a green picture, so that a screenshot tells how far the change is. */
async function withItem(options, run, { before, sources = COLORS.map(color => flat(color)) } = {}) {
  const item = await openItem('pixel-morph', options)
  const { page } = item
  page.setDefaultTimeout(6000)
  try {
    await page.evaluate(async (urls) => {
      // Small enough to leave room for the mouse around it.
      document.querySelector('main').style.cssText = 'max-width: 600px; margin: auto'
      const root = document.querySelector('.remco-pixel-morph')
      root.scrollIntoView({ block: 'center' })
      await Promise.all([...root.querySelectorAll('img')].map((img, index) => {
        img.src = urls[index]
        return img.decode().catch(() => {})
      }))
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
      await new Promise(resolve => setTimeout(resolve, 100))
    }, sources)
    await before?.(page)
    await run(item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

const set = (page, settings) => page.evaluate(value => window.remco.set(value), settings)
const playing = page => page.waitForSelector(`${ROOT}[data-playing]`)
const resting = page => page.waitForSelector(`${ROOT}:not([data-playing])`)
/** Waits until the image with this number is the one that people and screen readers get. */
const shown = (page, index) => page.waitForFunction(([selector, number]) => {
  const layers = [...document.querySelectorAll(`${selector}__layer`)]
  return layers.every((layer, i) => (getComputedStyle(layer).visibility === 'visible') === (i === number))
}, [ROOT, index])

/** How much of the picture is red, blue and green, from 0 to 1. */
async function shares(page) {
  const shot = await page.locator(ROOT).screenshot()
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = new OffscreenCanvas(120, 80)
    const context = canvas.getContext('2d')
    context.imageSmoothingEnabled = false
    context.drawImage(image, 0, 0, 120, 80)
    const { data: pixels } = context.getImageData(0, 0, 120, 80)
    const count = { red: 0, blue: 0, green: 0 }
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 150) count.red++
      else if (pixels[i + 2] > 150) count.blue++
      else if (pixels[i + 1] > 150) count.green++
    }
    for (const key in count) count[key] /= pixels.length / 4
    return count
  }, shot.toString('base64'))
}

/** Takes screenshots until one of them passes. */
async function until(page, passes) {
  let last
  for (let i = 0; i < 40; i++) {
    last = await shares(page)
    if (passes(last)) return last
  }
  assert.fail(`never happened, last seen ${JSON.stringify(last)}`)
}

async function assertNoFrames(page) {
  const count = await page.evaluate(async () => {
    const before = window.frameCount
    await new Promise(resolve => setTimeout(resolve, 150))
    return window.frameCount - before
  })
  assert.equal(count, 0, 'frames keep running')
}

test('the server sends every image with alt text, and only shows the active one', async () => {
  const html = await renderOnServer('pixel-morph')
  assert.equal(html.match(/<img[^>]+alt="[^"]+/g).length, 3)
  assert.equal(html.match(/data-shown/g).length, 1)
  assert.doesNotMatch(html, /<canvas/)
})

test('changing active morphs through a mix of both images, then rests on the real one', async () => {
  await withItem({ settings: { active: 0, duration: 1 } }, async ({ page }) => {
    assert.ok((await shares(page)).red > 0.97)
    await set(page, { active: 1, duration: 1 })
    await playing(page)
    await until(page, ({ red, blue }) => red > 0.05 && blue > 0.05)
    await resting(page)
    await shown(page, 1)
    assert.ok((await shares(page)).blue > 0.97)
    await assertNoFrames(page)
  })
})

test('pointing, tapping and Tab do nothing by default, so your buttons always match the image', async () => {
  await withItem({ settings: undefined }, async ({ page }) => {
    const pressed = () => page.$$eval('.demo__bar button', all => all.map(button => button.getAttribute('aria-pressed')).join())
    await page.click('.demo__bar button:nth-of-type(2)')
    await shown(page, 1)
    await resting(page)
    await page.hover(ROOT)
    await page.mouse.down()
    await page.mouse.up()
    await assertNoFrames(page)
    await shown(page, 1)
    assert.equal(await pressed(), 'false,true,false')
    assert.equal(await page.getAttribute(ROOT, 'tabindex'), null)
  })
})

test('hovering shows the next image, and leaving halfway turns around', async () => {
  await withItem({ settings: { trigger: 'hover', duration: 2 } }, async ({ page }) => {
    await page.hover(ROOT)
    await until(page, ({ blue }) => blue > 0.15)
    await page.mouse.move(2, 2)
    await shown(page, 0)
    const { red, blue } = await shares(page)
    assert.ok(red > 0.02 && blue > 0.02, 'it does not jump')
    await resting(page)
    assert.ok((await shares(page)).red > 0.97)
    await assertNoFrames(page)
  })
})

test('a third image halfway goes on from the picture as it is', async () => {
  await withItem({ settings: { active: 0, duration: 2 } }, async ({ page }) => {
    await set(page, { active: 1, duration: 2 })
    await until(page, ({ blue }) => blue > 0.3)
    await set(page, { active: 2, duration: 20 })
    await shown(page, 2)
    const { red, blue, green } = await shares(page)
    assert.ok(red + blue > 0.85 && blue > 0.2 && green < 0.15, 'the mix stays')
    await set(page, { active: 2, duration: 0.2 })
    await resting(page)
    assert.ok((await shares(page)).green > 0.97)
  })
})

test('keyboard focus shows the next image', async () => {
  await withItem({ settings: { trigger: 'hover', duration: 0.2 } }, async ({ page }) => {
    await page.evaluate(() => {
      const before = document.createElement('button')
      document.querySelector('.remco-pixel-morph').before(before)
      before.focus()
    })
    await page.keyboard.press('Tab')
    await shown(page, 1)
    assert.equal(await page.evaluate(() => document.activeElement.matches('.remco-pixel-morph')), true)
    await page.keyboard.press('Shift+Tab')
    await shown(page, 0)
    await resting(page)
    await set(page, { trigger: 'none' })
    await page.waitForFunction(selector => !document.querySelector(selector).hasAttribute('tabindex'), ROOT)
    await page.hover(ROOT)
    await assertNoFrames(page)
    await shown(page, 0)
  })
})

test('a tap shows the next image, another tap goes back', async () => {
  await withItem({ settings: { trigger: 'hover', duration: 0.2 }, touch: true, width: 390, height: 844 }, async ({ page }) => {
    await page.tap(ROOT)
    await shown(page, 1)
    await resting(page)
    await page.tap(ROOT)
    await shown(page, 0)
  })
})

test('images of another shape fill the frame, also after a resize halfway', async () => {
  await withItem({ settings: { active: 0, duration: 2 } }, async ({ page }) => {
    const before = await page.locator(ROOT).boundingBox()
    await set(page, { active: 1, duration: 2 })
    await playing(page)
    await page.setViewportSize({ width: 600, height: 900 })
    await page.waitForFunction((selector) => {
      const root = document.querySelector(selector)
      const canvas = root.querySelector('canvas')
      return canvas.width === Math.round(root.clientWidth * 2) && canvas.height === Math.round(root.clientHeight * 2)
    }, ROOT)
    const { red, blue } = await shares(page)
    assert.ok(red + blue > 0.95)
    await resting(page)
    assert.ok((await shares(page)).blue > 0.97)
    const after = await page.locator(ROOT).boundingBox()
    assert.ok(Math.abs(before.width / before.height - after.width / after.height) < 0.05)
  }, { sources: [flat(COLORS[0]), flat(COLORS[1], 300, 900), flat(COLORS[2])] })
})

test('without WebGL, with a cross-origin image, or with a broken one, it fades', async () => {
  const fades = async ({ page }) => {
    await set(page, { active: 1, duration: 5 })
    await shown(page, 1)
    assert.equal(await page.locator(`${ROOT}[data-playing]`).count(), 0)
    await assertNoFrames(page)
  }
  await withItem({ settings: { active: 0 } }, fades, {
    before: page => page.evaluate(() => { HTMLCanvasElement.prototype.getContext = () => null }),
  })
  await withItem({ settings: { active: 0 } }, fades, {
    before: async (page) => {
      const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
      await page.route('https://elsewhere.test/*', route => route.fulfill({ contentType: 'image/png', body: Buffer.from(pixel, 'base64') }))
      await page.evaluate((selector) => { document.querySelectorAll(`${selector} img`)[1].src = 'https://elsewhere.test/a.png' }, ROOT)
    },
  })
  await withItem({ settings: { active: 0 } }, fades, { sources: [flat(COLORS[0]), 'data:image/png;base64,bm8=', flat(COLORS[2])] })
})

test('a lost WebGL context halfway shows the image, and the next change works again', async () => {
  await withItem({ settings: { active: 0, duration: 20 } }, async ({ page, errors }) => {
    await set(page, { active: 1, duration: 20 })
    await playing(page)
    await page.evaluate(selector => document.querySelector(`${selector} canvas`).getContext('webgl').getExtension('WEBGL_lose_context').loseContext(), ROOT)
    await resting(page)
    await shown(page, 1)
    assert.ok((await shares(page)).blue > 0.97)
    // Chrome itself reports the loss that this test causes.
    errors.splice(0, errors.length, ...errors.filter(error => !error.includes('CONTEXT_LOST_WEBGL')))
    await set(page, { active: 2, duration: 1 })
    await playing(page)
    await until(page, ({ blue, green }) => blue > 0.05 && green > 0.05)
    await resting(page)
  })
})

test('off-screen it stops and frees its canvas', async () => {
  await withItem({ settings: { active: 0, duration: 20 } }, async ({ page }) => {
    await set(page, { active: 1, duration: 20 })
    await playing(page)
    await page.evaluate(() => scrollTo(0, 0))
    await resting(page)
    await shown(page, 1)
    await page.waitForFunction(selector => !document.querySelector(`${selector} canvas`), ROOT)
    await assertNoFrames(page)
  })
})

test('reduced motion: no canvas, also when it is switched on halfway', async () => {
  await withItem({ settings: { active: 0, duration: 20 }, reducedMotion: true }, async ({ page }) => {
    await set(page, { active: 1, duration: 20 })
    await shown(page, 1)
    assert.equal(await page.locator(`${ROOT} canvas`).count(), 0)

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await set(page, { active: 2, duration: 20 })
    await playing(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await resting(page)
    await shown(page, 2)
  })
})

test('unmounting halfway leaves nothing running', async () => {
  await withItem({ settings: { trigger: 'hover', duration: 20 } }, async ({ page }) => {
    await page.hover(ROOT)
    await playing(page)
    await page.evaluate((selector) => {
      window.oldRoot = document.querySelector(selector)
      window.remco.show(false)
    }, ROOT)
    await page.waitForFunction(selector => !document.querySelector(selector), ROOT)
    await assertNoFrames(page)
    await page.evaluate(() => window.oldRoot.dispatchEvent(new PointerEvent('pointerleave')))
    await assertNoFrames(page)
    assert.equal(await page.evaluate(() => window.oldRoot.querySelectorAll('canvas').length), 0)
  })
})
