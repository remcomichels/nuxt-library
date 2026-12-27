import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo with the glass in the middle of the screen. `prepare` runs before the page (re)loads. */
async function openGlass({ prepare, ...options } = {}) {
  const item = await openItem('glass', options)
  const { page, errors } = item
  try {
    if (prepare) {
      await prepare(page)
      await page.reload()
      await page.waitForFunction(() => window.remco)
    }
    await page.evaluate(() => {
      document.querySelector('.remco-glass').scrollIntoView({ block: 'center' })
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
    })
    return { ...item, page, errors }
  } catch (error) {
    await item.close()
    throw error
  }
}

/** Changes the component's CSS before the browser sees it. */
const rewriteCss = (page, change) => page.route(/Glass\.vue\?.*type=style/, async (route) => {
  const response = await route.fetch()
  await route.fulfill({ response, body: change(await response.text()) })
})

/** Waits until the glass bends what is behind it. */
const bending = page => page.waitForFunction(() =>
  /url\(/.test(getComputedStyle(document.querySelector('.remco-glass__lens')).backdropFilter)
  && document.querySelector('.remco-glass feImage')?.getAttribute('href'))

const lens = page => page.evaluate(() => {
  const root = document.querySelector('.remco-glass')
  const style = getComputedStyle(root.querySelector('.remco-glass__lens'))
  return {
    filter: style.backdropFilter,
    radius: getComputedStyle(root).borderRadius,
    tint: Number(getComputedStyle(root.querySelector('.remco-glass__tint')).opacity),
    map: root.querySelector('feImage')?.getAttribute('href'),
    scale: Number(root.querySelector('feDisplacementMap')?.getAttribute('scale')),
  }
})

const frames = (page, ms) => page.evaluate(async (wait) => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, wait))
  return window.frameCount - before
}, ms)

const light = page => page.locator('.remco-glass__light').first().evaluate(element => Number(element.style.opacity))

/** Colours along a horizontal line through the glass, as [r, g, b], from its left edge to its right. */
async function pixels(page) {
  // Only the glass itself, not what lies on it.
  await page.addStyleTag({ content: '.remco-glass > :not([aria-hidden]) { visibility: hidden !important }' })
  const { x, y, width, height } = await page.locator('.remco-glass').boundingBox()
  const image = (await page.screenshot({ clip: { x, y: y + height / 2, width, height: 2 }, scale: 'css' })).toString('base64')
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, 1)
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    const { data: bytes } = context.getImageData(0, 0, bitmap.width, 1)
    return Array.from({ length: bitmap.width }, (_, index) => [...bytes.slice(index * 4, index * 4 + 3)])
  }, image)
}

/** Replaces the scene behind the glass. */
const backdrop = (page, background) => page.addStyleTag({
  content: `.stage > svg { display: none } .stage { background: ${background} !important }`,
})

const luminance = rgb => rgb
  .map(value => value / 255)
  .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)

test('the content is in the server HTML, on frosted glass that needs no JavaScript', async () => {
  const html = await renderOnServer('glass')
  assert.match(html, /Slow Ferry/)
  assert.match(html, /blur\(/)
  assert.doesNotMatch(html, /<filter|visibility:\s*hidden/)
})

test('Chrome bends the backdrop at the edges and leaves the middle straight', async () => {
  const { page, errors, close } = await openGlass({ settings: { blur: 0, tint: 0, saturation: 1, bend: 0 } })
  try {
    await bending(page)
    // From black to white, so a pixel that looks to the right gets lighter.
    await backdrop(page, 'linear-gradient(90deg, #000 calc(50% - 230px), #fff calc(50% + 230px))')
    const straight = await pixels(page)
    await page.evaluate(() => window.remco.set({ blur: 0, tint: 0, saturation: 1, bend: 40 }))
    await page.waitForFunction(() => Number(document.querySelector('.remco-glass feDisplacementMap').getAttribute('scale')) > 0)
    const bent = await pixels(page)
    const lighter = (from, to) => {
      const part = bent.map((rgb, index) => rgb[1] - straight[index][1])
        .slice(Math.round(from * bent.length), Math.round(to * bent.length))
      return part.reduce((sum, value) => sum + value, 0) / part.length
    }
    assert.ok(lighter(0.01, 0.03) > 6, `left edge looks inwards: ${lighter(0.01, 0.03)}`)
    assert.ok(lighter(0.97, 0.99) < -6, `right edge looks inwards: ${lighter(0.97, 0.99)}`)
    assert.ok(Math.abs(lighter(0.3, 0.7)) < 1.5, `middle: ${lighter(0.3, 0.7)}`)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('white text stays readable on a white backdrop, bent or frosted', async () => {
  const { page, close } = await openGlass()
  try {
    await bending(page)
    await backdrop(page, '#fff')
    const contrast = async () => {
      const line = await pixels(page)
      return 1.05 / (luminance(line[Math.round(line.length / 2)]) + 0.05)
    }
    assert.ok(await contrast() >= 4.5, `bent: ${await contrast()}`)
    await page.addStyleTag({ content: '.remco-glass__lens { backdrop-filter: blur(12px) !important }' })
    assert.ok(await contrast() >= 4.5, `frosted: ${await contrast()}`)
  } finally { await close() }
})

test('settings respond live, and only size, radius and depth draw a new map', async () => {
  const { page, close } = await openGlass()
  try {
    await bending(page)
    const before = await lens(page)
    await page.evaluate(() => window.remco.set({ blur: 7, bend: 20, saturation: 2, tint: 0.3, highlight: 0 }))
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.remco-glass__lens')).backdropFilter.includes('blur(7px)'))
    const after = await lens(page)
    assert.match(after.filter, /saturate\(2\)/)
    assert.equal(after.scale, 40)
    assert.equal(after.tint, 0.3)
    assert.equal(after.map, before.map)
    assert.equal(await page.locator('.remco-glass__light').count(), 0)

    const changedFrom = map => page.waitForFunction(old => document.querySelector('.remco-glass feImage').getAttribute('href') !== old, map)
    await page.evaluate(() => window.remco.set({ radius: 4 }))
    await changedFrom(after.map)
    const square = await lens(page)
    assert.equal(square.radius, '4px')
    await page.evaluate(() => window.remco.set({ radius: 4, depth: 10 }))
    await changedFrom(square.map)
  } finally { await close() }
})

test('the map follows the size of the glass', async () => {
  const { page, close } = await openGlass()
  try {
    await bending(page)
    const { map } = await lens(page)
    await page.locator('.remco-glass').evaluate((element) => { element.style.width = '260px' })
    await page.waitForFunction(old => document.querySelector('.remco-glass feImage').getAttribute('href') !== old, map)
    const [width, image] = await page.locator('.remco-glass feImage').evaluate(async (element) => {
      const picture = new Image()
      picture.src = element.getAttribute('href')
      await picture.decode()
      return [Number(element.getAttribute('width')), picture.naturalWidth]
    })
    assert.equal(width, 260)
    assert.equal(image, 260)
  } finally { await close() }
})

test('browsers that cannot bend get frosted glass', async () => {
  const { page, errors, close } = await openGlass({
    prepare: async (page) => {
      await page.addInitScript(() => { delete Navigator.prototype.userAgentData })
      // Safari and Firefox don't know this media feature either.
      await rewriteCss(page, css => css.replaceAll('prefers-reduced-transparency', 'no-such-feature'))
    },
  })
  try {
    const { filter, map, tint } = await lens(page)
    assert.match(filter, /blur\(1\dpx\) saturate/)
    assert.doesNotMatch(filter, /url/)
    assert.equal(map, undefined)
    assert.equal(tint, 0.6)
    assert.ok(await page.getByText('Slow Ferry').isVisible())
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the glass is almost solid without backdrop-filter, or when people ask for less transparency', async () => {
  const { page, close } = await openGlass({
    prepare: page => rewriteCss(page, css => css.replace(/@supports[^{]*\{/, '@supports (no-such-property: 1) {')),
  })
  try {
    const { filter, tint } = await lens(page)
    assert.equal(filter, 'none')
    assert.ok(tint >= 0.9)
  } finally { await close() }

  const calm = await openGlass()
  try {
    await bending(calm.page)
    const client = await calm.page.context().newCDPSession(calm.page)
    await client.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] })
    const { filter, tint } = await lens(calm.page)
    assert.equal(filter, 'none')
    assert.ok(tint >= 0.9)
  } finally { await calm.close() }
})

test('the light follows the pointer, rests, and goes out', async () => {
  const { page, errors, close } = await openGlass({ settings: { smoothing: 0.1, highlight: 0.5 } })
  try {
    const { x, y, width, height } = await page.locator('.remco-glass').boundingBox()
    await page.mouse.move(x + width * 0.8, y + height / 2)
    await page.waitForFunction(() => document.querySelector('.remco-glass__light').style.opacity === '1')
    const left = await page.locator('.remco-glass__light').first().evaluate((element) => {
      const box = element.getBoundingClientRect()
      return box.left + box.width / 2
    })
    assert.ok(Math.abs(left - x - width * 0.8) < 3, `${left}`)
    assert.equal(await frames(page, 150), 0, 'no frames while the pointer rests')
    await page.mouse.move(2, 2)
    await page.waitForFunction(() => document.querySelector('.remco-glass__light').style.opacity === '0')
    assert.equal(await frames(page, 150), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the player in the demo moves with the mouse and the arrow keys', async () => {
  const { page, close } = await openGlass()
  try {
    const player = page.locator('.remco-glass')
    const before = await player.boundingBox()
    await page.mouse.move(before.x + 120, before.y + 10)
    await page.mouse.down()
    await page.mouse.move(before.x + 170, before.y - 90, { steps: 3 })
    await page.mouse.up()
    const dragged = await player.boundingBox()
    assert.ok(Math.abs(dragged.x - before.x - 50) < 1 && Math.abs(dragged.y - before.y + 100) < 1)
    await player.focus()
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction(x => document.querySelector('.remco-glass').getBoundingClientRect().x > x + 10, dragged.x)
    await page.getByRole('button', { name: 'Play' }).click()
    assert.ok(await page.getByRole('button', { name: 'Pause' }).isVisible())
  } finally { await close() }
})

test('reduced motion and touch: glass without a moving light', async () => {
  const calm = await openGlass({ reducedMotion: true })
  try {
    await bending(calm.page)
    await calm.page.locator('.remco-glass').hover({ position: { x: 100, y: 10 } })
    assert.equal(await frames(calm.page, 150), 0)
    assert.equal(await light(calm.page), 0)
  } finally { await calm.close() }

  const phone = await openGlass({ touch: true, width: 390, height: 844 })
  try {
    const { x, y } = await phone.page.locator('.remco-glass').boundingBox()
    await phone.page.touchscreen.tap(x + 60, y + 10)
    assert.equal(await frames(phone.page, 150), 0)
    assert.equal(await light(phone.page), 0)
  } finally { await phone.close() }
})

test('unmounting while the light moves and the glass resizes leaves nothing behind', async () => {
  const { page, errors, close } = await openGlass({ settings: { smoothing: 2 } })
  try {
    await bending(page)
    await page.locator('.remco-glass').hover({ position: { x: 100, y: 10 } })
    await page.locator('.remco-glass').evaluate((element) => { element.style.width = '250px' })
    await page.evaluate(() => {
      window.maps = 0
      const draw = HTMLCanvasElement.prototype.toDataURL
      HTMLCanvasElement.prototype.toDataURL = function (...args) { window.maps++; return draw.apply(this, args) }
      window.remco.show(false)
    })
    await page.waitForFunction(() => !document.querySelector('.remco-glass, filter'))
    assert.equal(await frames(page, 250), 0)
    assert.equal(await page.evaluate(() => window.maps), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})
