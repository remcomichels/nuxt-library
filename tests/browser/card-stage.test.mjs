// What all 3D picture galleries share, tested with the ring gallery.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { linkedCovers } from './linkedCovers.mjs'

const STAGE = '.remco-card-stage'
const STILL = { speed: 0, smoothing: 0.3 }

async function withGallery(options, run) {
  const { page, errors, close } = await openItem('ring-gallery', { width: 900, ...options, settings: { images: linkedCovers, ...options.settings } })
  try {
    await page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
    await run(page, errors)
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
}

const middle = async (page) => {
  const box = await page.locator(STAGE).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
/** How many different colours the drawing has. 1 is an empty canvas. */
const colourCount = async (page) => {
  const data = (await page.locator(STAGE).screenshot({ scale: 'css' })).toString('base64')
  return page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d')
    context.drawImage(picture, 0, 0)
    const { data: pixels } = context.getImageData(0, 0, picture.width, picture.height)
    const seen = new Set()
    for (let i = 0; i < pixels.length; i += 40) seen.add(pixels[i] << 16 | pixels[i + 1] << 8 | pixels[i + 2])
    return seen.size
  }, data)
}
const drawn = async (page) => {
  await page.waitForSelector(`${STAGE}.is-ready`)
  await page.waitForTimeout(1300)
  assert.ok(await colourCount(page) > 20, 'pictures are drawn')
}
const framesIn = (page, ms) => page.evaluate(async (ms) => {
  const request = window.requestAnimationFrame
  let count = 0
  window.requestAnimationFrame = callback => (count++, request.call(window, callback))
  await new Promise(resolve => setTimeout(resolve, ms))
  window.requestAnimationFrame = request
  return count
}, ms)
const clicked = async (page, { x, y }) => {
  await page.evaluate(() => history.replaceState(null, '', '#'))
  await page.mouse.click(x, y)
  return page.evaluate(() => location.hash)
}

test('the server sends every picture with its description', async () => {
  const html = await renderOnServer('ring-gallery')
  assert.equal(html.match(/<img /g).length, 12)
  assert.match(html, /alt="Low Tide:/)
  assert.doesNotMatch(html, /href=/, 'the demo has no links')
})

test('it draws, rests when nothing moves, and stops off-screen', () => withGallery({ settings: STILL }, async (page) => {
  await drawn(page)
  assert.equal(await framesIn(page, 300), 0, 'nothing moves')
  await page.evaluate(() => window.remco.set({ images: window.__settings.images, stepped: false, speed: 1 }))
  assert.ok(await framesIn(page, 300) > 5, 'it turns')
  await page.evaluate(() => window.remco.set({ images: window.__settings.images, stepped: false, speed: 1, paused: true }))
  await page.waitForTimeout(300)
  assert.equal(await framesIn(page, 300), 0, 'paused')
  await page.evaluate(() => { window.remco.set({ images: window.__settings.images, stepped: false, speed: 1 }); scrollTo(0, 0) })
  await page.evaluate(() => { document.querySelector('main').style.marginTop = '2000px' })
  await page.waitForTimeout(300)
  assert.equal(await framesIn(page, 300), 0, 'off-screen')
}))

test('a click opens the picture under the mouse, a drag does not', () => withGallery({ settings: STILL }, async (page) => {
  await drawn(page)
  const centre = await middle(page)
  assert.equal(await clicked(page, centre), '#low-tide')
  await page.evaluate(() => history.replaceState(null, '', '#'))
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x - 150, centre.y, { steps: 6 })
  await page.mouse.up()
  assert.equal(await page.evaluate(() => location.hash), '')
  await page.waitForTimeout(900)
  assert.notEqual(await clicked(page, centre), '#low-tide')
}))

test('without links a click only tells which picture it was', () => withGallery({ settings: { ...STILL, images: linkedCovers.map(({ src, alt }) => ({ src, alt })) } }, async (page) => {
  await drawn(page)
  const centre = await middle(page)
  const scrolled = await page.evaluate(() => scrollY)
  assert.equal(await clicked(page, centre), '')
  assert.equal(await page.evaluate(() => scrollY), scrolled)
  assert.equal(await page.locator(STAGE).evaluate(stage => getComputedStyle(stage).cursor), 'grab')
  // The click gave the gallery itself the focus, so the arrow keys still work.
  const before = await page.locator(STAGE).screenshot()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(700)
  assert.ok(!before.equals(await page.locator(STAGE).screenshot()))
}))

test('Tab brings a picture to the front, and the arrow keys go to the next', () => withGallery({ settings: STILL }, async (page) => {
  await drawn(page)
  const centre = await middle(page)
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab')
  await page.waitForTimeout(700)
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#field-notes')
  assert.equal(await clicked(page, centre), '#field-notes')
  // The click took the focus away, as on any page.
  await page.locator(`${STAGE} a`).nth(3).focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(700)
  assert.equal(await clicked(page, centre), '#soft-landing')
}))

test('reduced motion: it is drawn and stands still, but can be dragged', () => withGallery({ settings: { stepped: false, speed: 2 }, reducedMotion: true }, async (page) => {
  await drawn(page)
  assert.equal(await framesIn(page, 300), 0)
  const centre = await middle(page)
  assert.equal(await clicked(page, centre), '#low-tide')
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x - 220, centre.y, { steps: 6 })
  await page.waitForTimeout(100)
  await page.mouse.up()
  await page.waitForTimeout(300)
  assert.notEqual(await clicked(page, centre), '#low-tide')
}))

test('smaller cards do not make the pictures load again', () => withGallery({ settings: { ...STILL, cardSize: 58 } }, async (page) => {
  await drawn(page)
  await page.evaluate(() => window.remco.set({ images: window.__settings.images, speed: 0, cardSize: 12 }))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))))
  const centre = await middle(page)
  const shot = await page.screenshot({ clip: { x: centre.x - 4, y: centre.y - 4, width: 8, height: 8 }, omitBackground: true })
  const settled = await (await page.waitForTimeout(900), page.screenshot({ clip: { x: centre.x - 4, y: centre.y - 4, width: 8, height: 8 }, omitBackground: true }))
  assert.ok(shot.equals(settled), 'the middle card is there at once')
}))

test('without WebGL the plain row of pictures shows', async () => {
  const { page, close } = await openItem('ring-gallery', { width: 900 })
  try {
    await page.evaluate(() => {
      window.remco.show(false)
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : original.call(this, type, ...rest) }
    })
    await page.waitForFunction(() => !document.querySelector('.remco-card-stage'))
    await page.evaluate(() => { window.remco.show(true) })
    await page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
    await page.waitForSelector(`${STAGE}.is-plain`)
    const box = await page.locator(`${STAGE} img`).first().boundingBox()
    assert.ok(box.width > 150 && box.height > 150)
    assert.equal(await page.locator(`${STAGE} canvas`).count(), 0)
  } finally {
    await close()
  }
})

test('unmounting gives the drawing back, so many can follow each other', () => withGallery({ settings: STILL }, async (page) => {
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-card-stage'))
    await page.evaluate(() => window.remco.show(true))
    await page.waitForSelector(`${STAGE}.is-ready`)
  }
  await drawn(page)
}))

test('on a touch screen a swipe up scrolls the page', () => withGallery({ settings: STILL, touch: true, width: 390 }, async (page) => {
  await drawn(page)
  assert.equal(await page.locator(STAGE).evaluate(stage => getComputedStyle(stage).touchAction), 'pan-y pinch-zoom')
}))
