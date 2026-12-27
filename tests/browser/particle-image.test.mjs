import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const ROOT = '.remco-particle-image'
const svg = (color, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${color}"/>${extra}</svg>`
const dataUri = (...args) => `data:image/svg+xml,${encodeURIComponent(svg(...args))}`
const RED = dataUri('#f00')
const BLUE = dataUri('#00f')
// Solid, large particles, so a pixel of the picture always has a colour.
const SOLID = { src: RED, gap: 4, size: 8, duration: 0.3, smoothing: 0.3, radius: 80, strength: 60 }

/** Opens the demo, scrolled to the image, counting frames and WebGL contexts. */
async function withItem({ scroll = true, before, ...options }, run) {
  const item = await openItem('particle-image', { settings: SOLID, ...options })
  try {
    await item.page.evaluate(() => {
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = callback => request((now) => { window.frameCount++; callback(now) })
    })
    if (before) await item.page.evaluate(before)
    if (scroll) await scrollToImage(item.page)
    await run(item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

const scrollToImage = page => page.$eval(ROOT, el => el.scrollIntoView({ block: 'center' }))
const state = page => page.$eval(ROOT, el => el.dataset.state)
const imageOpacity = page => page.$eval(`${ROOT} img`, el => Number(getComputedStyle(el).opacity))
const imageShows = page => page.waitForFunction(root => getComputedStyle(document.querySelector(`${root} img`)).opacity === '1', ROOT, { timeout: 3000 })
const set = (page, settings) => page.evaluate(value => window.remco.set(value), { ...SOLID, ...settings })

/** What is on the screen at a point of the image; 0.5, 0.5 is the middle. */
async function colorAt(page, x, y) {
  const box = await page.locator(ROOT).boundingBox()
  const clip = { x: Math.round(box.x + box.width * x) - 3, y: Math.round(box.y + box.height * y) - 3, width: 6, height: 6 }
  const png = (await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(1, 1).getContext('2d')
    context.drawImage(bitmap, 0, 0, 1, 1)
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
    if (red > 180 && blue < 80 && green < 80) return 'red'
    if (blue > 180 && red < 80 && green < 80) return 'blue'
    return red + green + blue < 120 ? 'empty' : `rgb(${red}, ${green}, ${blue})`
  }, png)
}

async function waitForColor(page, x, y, color) {
  let seen
  for (let attempt = 0; attempt < 40; attempt++) {
    seen = await colorAt(page, x, y)
    if (seen === color) return
    await page.waitForTimeout(50)
  }
  assert.fail(`expected ${color} at ${x}, ${y}, but saw ${seen}`)
}

/** Resolves when no frame has run for a while. */
const rest = page => page.waitForFunction(() => {
  if (window.frameCount !== window.lastCount) {
    window.lastCount = window.frameCount
    window.restingSince = performance.now()
  }
  return performance.now() - window.restingSince > 200
}, null, { polling: 50, timeout: 5000 })

async function moveTo(page, x, y) {
  const box = await page.locator(ROOT).boundingBox()
  await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 4 })
}

test('the server sends an ordinary image with its alt text', async () => {
  const html = await renderOnServer('particle-image')
  assert.match(html, /<img[^>]+src="data:image/)
  assert.match(html, /<img[^>]+alt="[^"]+/)
  assert.doesNotMatch(html, /<canvas/)
})

test('particles build the image when it is reached, and then the loop stops', async () => {
  await withItem({ scroll: false }, async ({ page }) => {
    await rest(page)
    await scrollToImage(page)
    await waitForColor(page, 0.5, 0.5, 'red')
    await waitForColor(page, 0.05, 0.95, 'red')
    assert.equal(await state(page), 'particles')
    assert.equal(await imageOpacity(page), 0, 'only the particles are visible')
    assert.equal(await page.getByRole('img').count(), 1, 'screen readers find one image')
    assert.equal(await page.$eval(`${ROOT} canvas`, el => `${el.ariaHidden} ${getComputedStyle(el).pointerEvents}`), 'true none')
    await rest(page)
  })
})

test('the pointer pushes particles away, they flow back, and the loop stops both times', async () => {
  await withItem({}, async ({ page }) => {
    await waitForColor(page, 0.5, 0.5, 'red')
    await moveTo(page, 0.5, 0.5)
    await waitForColor(page, 0.5, 0.5, 'empty')
    await rest(page)
    assert.equal(await colorAt(page, 0.5, 0.5), 'empty')
    assert.equal(await colorAt(page, 0.1, 0.1), 'red', 'particles further away stay')

    await page.mouse.move(2, 2)
    await waitForColor(page, 0.5, 0.5, 'red')
    await rest(page)
  })
})

test('settings respond while it is on the screen', async () => {
  await withItem({}, async ({ page }) => {
    await waitForColor(page, 0.5, 0.5, 'red')
    await set(page, { size: 0.5, gap: 12 })
    await waitForColor(page, 0.5, 0.5, 'empty')
    await set(page, { strength: 0 })
    await waitForColor(page, 0.5, 0.5, 'red')
    await moveTo(page, 0.5, 0.5)
    await rest(page)
    assert.equal(await colorAt(page, 0.5, 0.5), 'red')
  })
})

test('a new src flies in, and a broken one shows the ordinary image', async () => {
  await withItem({}, async ({ page }) => {
    await waitForColor(page, 0.5, 0.5, 'red')
    await set(page, { src: BLUE })
    await waitForColor(page, 0.5, 0.5, 'blue')
    await set(page, { src: 'data:image/png;base64,bm90IGFuIGltYWdl' })
    await imageShows(page)
    assert.equal(await page.locator(`${ROOT} canvas`).count(), 0)
    await set(page, { src: RED })
    await waitForColor(page, 0.5, 0.5, 'red')
    assert.equal(await state(page), 'particles')
  })
})

test('transparent parts stay empty', async () => {
  const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="300" height="400" fill="#f00"/></svg>')}`
  await withItem({ settings: { ...SOLID, src } }, async ({ page }) => {
    await waitForColor(page, 0.25, 0.5, 'red')
    assert.equal(await colorAt(page, 0.75, 0.5), 'empty')
  })
})

test('an image from another website works with CORS, and is an ordinary image without', async () => {
  const item = await openItem('particle-image', { settings: SOLID })
  const { page, errors } = item
  try {
    // Playwright allows CORS for every answer it gives, so refuse by hand.
    await page.route('https://images.example/**', (route) => {
      const { origin } = route.request().headers()
      if (origin && route.request().url().includes('closed')) return route.abort()
      return route.fulfill({ contentType: 'image/svg+xml', body: svg('#00f') })
    })
    await scrollToImage(page)
    await set(page, { src: 'https://images.example/open.svg' })
    await waitForColor(page, 0.5, 0.5, 'blue')
    assert.equal(await state(page), 'particles')

    await set(page, { src: 'https://images.example/closed.svg' })
    await imageShows(page)
    await waitForColor(page, 0.5, 0.5, 'blue')
    // The browser itself reports the refused request; nothing else may go wrong.
    assert.deepEqual(errors.filter(error => !/CORS|ERR_FAILED/.test(error)), [])
  } finally { await item.close() }
})

test('without WebGL the ordinary image shows', async () => {
  await withItem({
    before: () => {
      HTMLCanvasElement.prototype.getContext = () => null
      window.remco.show(false)
      setTimeout(() => window.remco.show(true), 50)
    },
    scroll: false,
  }, async ({ page }) => {
    await page.waitForSelector(ROOT, { state: 'detached' })
    await page.waitForSelector(ROOT)
    await scrollToImage(page)
    await imageShows(page)
    await waitForColor(page, 0.5, 0.5, 'red')
  })
})

test('a lost WebGL context shows the image, and the particles return with it', async () => {
  await withItem({}, async ({ page }) => {
    await waitForColor(page, 0.5, 0.5, 'red')
    await page.$eval(`${ROOT} canvas`, (canvas) => {
      window.lose = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
      window.lose.loseContext()
    })
    await imageShows(page)
    assert.equal(await page.locator(`${ROOT} canvas`).isVisible(), false, 'browsers draw a broken icon in a lost canvas')
    await page.evaluate(() => window.lose.restoreContext())
    await page.waitForFunction(root => document.querySelector(root).dataset.state === 'particles', ROOT, { timeout: 3000 })
    await waitForColor(page, 0.5, 0.5, 'red')
  })
})

test('the canvas is released off-screen and never makes the page wider', async () => {
  await withItem({ width: 390, height: 844, settings: { ...SOLID, scatter: 300 } }, async ({ page }) => {
    await waitForColor(page, 0.5, 0.5, 'red')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    await page.evaluate(() => {
      document.querySelector('#app').lastElementChild.style.height = '400vh'
      scrollTo(0, 1e6)
    })
    await page.waitForSelector(`${ROOT} canvas`, { state: 'detached', timeout: 3000 })
    await scrollToImage(page)
    await waitForColor(page, 0.5, 0.5, 'red')
    await page.setViewportSize({ width: 320, height: 844 })
    await page.waitForFunction(root => document.querySelector(`${root} canvas`).getBoundingClientRect().right <= 320, ROOT, { timeout: 3000 })
    await waitForColor(page, 0.95, 0.5, 'red')
  })
})

test('touch pushes too, and scrolling stays possible', async () => {
  // The test page has no viewport tag, so a phone would show it zoomed out.
  const before = () => { document.head.insertAdjacentHTML('beforeend', '<meta name="viewport" content="width=device-width">') }
  await withItem({ touch: true, width: 390, height: 844, before }, async ({ page }) => {
    await waitForColor(page, 0.5, 0.5, 'red')
    const box = await page.locator(ROOT).boundingBox()
    const client = await page.context().newCDPSession(page)
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await waitForColor(page, 0.5, 0.5, 'empty')
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await waitForColor(page, 0.5, 0.5, 'red')
    assert.match(await page.$eval(ROOT, el => getComputedStyle(el).touchAction), /pan-y/)
  })
})

test('reduced motion shows the ordinary image, also when it is switched on halfway', async () => {
  await withItem({ reducedMotion: true }, async ({ page }) => {
    assert.equal(await imageOpacity(page), 1)
    assert.equal(await page.locator(`${ROOT} canvas`).count(), 0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.waitForFunction(root => document.querySelector(root).dataset.state === 'particles', ROOT, { timeout: 3000 })
    await waitForColor(page, 0.5, 0.5, 'red')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForSelector(`${ROOT} canvas`, { state: 'detached', timeout: 3000 })
    assert.equal(await imageOpacity(page), 1)
  })
})

test('unmounting mid-flight stops everything and frees the WebGL context', async () => {
  await withItem({ settings: { ...SOLID, duration: 10 } }, async ({ page }) => {
    await page.waitForSelector(`${ROOT} canvas`)
    await page.waitForFunction(() => window.frameCount > 10)
    await page.evaluate((root) => {
      window.context = document.querySelector(`${root} canvas`).getContext('webgl2')
      window.remco.show(false)
    }, ROOT)
    await page.waitForSelector(ROOT, { state: 'detached' })
    await page.waitForFunction(() => window.context.isContextLost(), null, { timeout: 3000 })
    await rest(page)
    await page.setViewportSize({ width: 800, height: 700 })
    await rest(page)
  })
})
