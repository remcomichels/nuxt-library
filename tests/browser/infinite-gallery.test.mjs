import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const COMPONENT = join(import.meta.dirname, '../../library/infinite-gallery/InfiniteGallery.vue')
const ROOT = '.remco-infinite-gallery'
// No drift, so nothing moves unless the test moves it.
const STILL = { drift: 0, smoothing: 0.1 }

/** Opens the demo with the gallery in the middle of the screen. */
async function openGallery({ settings, ...options } = {}) {
  const item = await openItem('infinite-gallery', { settings: { ...STILL, ...settings }, ...options })
  const { page } = item
  try {
    await page.waitForSelector(`${ROOT}--ready`, { timeout: 2000 })
    await page.evaluate((selector) => {
      window.gallery = document.querySelector(selector)
      gallery.scrollIntoView({ block: 'center', behavior: 'instant' })
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
      window.clicks = 0
      document.addEventListener('click', (event) => {
        if (event.target.closest('a') && !event.defaultPrevented) window.clicks++
        event.preventDefault()
      })
      /** Every visible picture: where it is and which one. */
      window.items = () => [...gallery.querySelectorAll('.remco-infinite-gallery__copy > *')].map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect()
        return { x, y, width, height }
      })
    }, ROOT)
    await rest(page)
    const box = await page.locator(ROOT).boundingBox()
    return { ...item, box, center: { x: box.x + box.width / 2, y: box.y + box.height / 2 } }
  } catch (error) {
    await item.close()
    throw error
  }
}

/** Resolves with all positions once nothing has moved for a few frames. */
const rest = page => page.evaluate(() => new Promise((resolve, reject) => {
  const begin = performance.now()
  let previous
  let still = 0
  const timer = setInterval(() => {
    const now = JSON.stringify(window.items())
    still = now === previous ? still + 1 : 0
    previous = now
    if (still < 4 && performance.now() - begin < 4000) return
    clearInterval(timer)
    if (still < 4) reject(new Error('the gallery keeps moving'))
    else resolve(window.items())
  }, 25)
}))

/** The loop stops: no frames for a while. */
const asleep = page => page.waitForFunction(async () => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, 100))
  return window.frameCount === before
}, null, { timeout: 2500, polling: 50 })

/** Drags with the mouse and waits a moment before letting go, so it doesn't glide on. */
async function drag(page, from, dx, dy) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 })
  await page.waitForTimeout(200)
  await page.mouse.up()
}

/** How far most pictures moved. The few that wrapped around are outvoted. */
function shift(before, after) {
  const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]
  return { x: median(after.map((item, i) => item.x - before[i].x)), y: median(after.map((item, i) => item.y - before[i].y)) }
}

/** Points of the gallery that are further than one gap away from every picture. */
const holes = (page, gap) => page.evaluate((gap) => {
  const box = gallery.getBoundingClientRect()
  const all = window.items()
  const empty = []
  for (let x = box.left + 2; x < box.right; x += 20) {
    for (let y = box.top + 2; y < box.bottom; y += 20) {
      const near = all.some(item => x >= item.x - gap && x <= item.x + item.width + gap && y >= item.y - gap && y <= item.y + item.height + gap)
      if (!near) empty.push([x, y])
    }
  }
  return empty
}, gap + 2)

const press = (page, key) => page.locator(ROOT).focus().then(() => page.keyboard.press(key))

test('the server HTML has every picture once, as an ordinary grid', async () => {
  const html = await renderOnServer('infinite-gallery')
  assert.equal(html.match(/<a /g).length, 12)
  assert.equal(html.match(/remco-infinite-gallery__copy/g).length, 1)
  assert.ok(!/--ready|transform:|opacity:\s*0[;"]|visibility|tabindex/.test(html))
})

test('dragging moves the plane both ways, never shows a hole and then stops its loop', async () => {
  const { page, errors, close, center } = await openGallery({ settings: { depth: 0, scale: 1 } })
  try {
    const before = await rest(page)
    await drag(page, center, 130, -90)
    const moved = shift(before, await rest(page))
    // The first few pixels only decide whether it is a drag.
    assert.ok(moved.x > 90 && moved.x < 131 && moved.y < -50 && moved.y > -91, JSON.stringify(moved))
    for (const [dx, dy] of [[600, 250], [500, -250], [-650, -200]]) {
      await drag(page, center, dx, dy)
      await rest(page)
      assert.deepEqual(await holes(page, 20), [])
    }
    await page.mouse.move(2, 2)
    await asleep(page)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('it glides on after a flick', async () => {
  const { page, close, center } = await openGallery({ settings: { smoothing: 0.35, depth: 0, scale: 1 } })
  try {
    const before = await rest(page)
    await page.mouse.move(center.x, center.y)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(center.x - i * 18, center.y)
      await page.waitForTimeout(12)
    }
    await page.mouse.up()
    const moved = shift(before, await rest(page))
    assert.ok(moved.x < -165, `moved ${moved.x} for a flick of 144`)
  } finally { await close() }
})

test('a click opens a link, a drag never does', async () => {
  const { page, close, center } = await openGallery()
  try {
    await page.mouse.click(center.x, center.y)
    assert.equal(await page.evaluate(() => window.clicks), 1)
    await drag(page, center, 60, 0)
    await drag(page, center, -60, 0)
    assert.equal(await page.evaluate(() => window.clicks), 1)
    await rest(page)
    await page.mouse.click(center.x, center.y)
    assert.equal(await page.evaluate(() => window.clicks), 2)
  } finally { await close() }
})

test('copies fill a wide gallery: clickable, but hidden from screen readers and the Tab key', async () => {
  const { page, errors, close } = await openGallery({ settings: { itemWidth: 120 } })
  try {
    assert.deepEqual(await holes(page, 20), [])
    const state = await page.evaluate(() => {
      const [first, ...others] = gallery.querySelectorAll('.remco-infinite-gallery__copy')
      const links = others.flatMap(copy => [...copy.querySelectorAll('a')])
      const box = gallery.getBoundingClientRect()
      const seen = links.map(link => link.getBoundingClientRect()).find(rect =>
        rect.left > box.left && rect.right < box.right && rect.top > box.top && rect.bottom < box.bottom)
      return {
        copies: others.length,
        firstHidden: first.ariaHidden,
        firstTab: first.querySelector('a').tabIndex,
        hidden: others.every(copy => copy.ariaHidden === 'true'),
        reachable: links.filter(link => link.tabIndex >= 0).length,
        x: seen.x + seen.width / 2,
        y: seen.y + seen.height / 2,
      }
    })
    assert.ok(state.copies > 0)
    assert.deepEqual([state.firstHidden, state.firstTab, state.hidden, state.reachable], [null, 0, true, 0])
    await page.mouse.click(state.x, state.y)
    assert.equal(await page.evaluate(() => window.clicks), 1)
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('[aria-hidden]')), false)
    // The same picture is hardly ever right next to itself.
    const twins = await page.evaluate(() => {
      const all = [...gallery.querySelectorAll('a')].map((link) => {
        const { x, y, height } = link.getBoundingClientRect()
        return { name: link.textContent, x, y, bottom: y + height }
      })
      return all.filter(a => all.some(b => a !== b && a.name === b.name && Math.abs(a.x - b.x) < 150 && a.y < b.bottom && b.y < a.bottom)).length
    })
    assert.ok(twins <= 2, `${twins} pictures next to their twin`)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('arrow keys move the plane, and Tab brings a link into view', async () => {
  const { page, close, box } = await openGallery({ settings: { smoothing: 0, depth: 0, scale: 1 } })
  try {
    const before = await rest(page)
    const scroll = await page.evaluate(() => scrollY)
    await press(page, 'ArrowRight')
    await press(page, 'ArrowDown')
    const moved = shift(before, await rest(page))
    assert.ok(moved.x < -100 && moved.y < -100, JSON.stringify(moved))
    assert.equal(await page.evaluate(() => scrollY), scroll)

    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab')
      await rest(page)
      const { link, outer } = await page.evaluate(() => ({
        link: document.activeElement.closest('.remco-infinite-gallery a')?.getBoundingClientRect().toJSON(),
        outer: gallery.getBoundingClientRect().toJSON(),
      }))
      assert.ok(link && link.left >= outer.left - 1 && link.right <= outer.right + 1, `link ${i} is in view`)
      assert.ok(link.top >= outer.top - 1 && link.bottom <= outer.bottom + 1, `link ${i} is in view`)
      assert.ok(Math.abs(outer.height - box.height) < 1)
      assert.ok(outer.top < 900 && outer.bottom > 0)
    }
  } finally { await close() }
})

test('the wheel scrolls the page, unless you ask for it', async () => {
  const { page, close, center } = await openGallery({ settings: { depth: 0, scale: 1 } })
  try {
    const before = await page.evaluate(() => scrollY)
    await page.mouse.move(center.x, center.y)
    await page.mouse.wheel(0, 60)
    await page.waitForFunction(from => scrollY > from, before, { timeout: 2000 })

    await page.evaluate(settings => window.remco.set({ ...settings, wheel: true, depth: 0, scale: 1 }), STILL)
    const start = await rest(page)
    const scroll = await page.evaluate(() => scrollY)
    await page.evaluate(() => gallery.addEventListener('wheel', ({ deltaX, deltaY }) => { window.delta = { x: deltaX, y: deltaY } }))
    await page.mouse.wheel(40, 80)
    await page.waitForFunction(() => window.delta, null, { timeout: 2000 })
    const moved = shift(start, await rest(page))
    const delta = await page.evaluate(() => window.delta)
    assert.ok(delta.y > 0 && Math.abs(moved.x + delta.x) < 1 && Math.abs(moved.y + delta.y) < 1, JSON.stringify({ moved, delta }))
    assert.equal(await page.evaluate(() => scrollY), scroll)
  } finally { await close() }
})

test('touch: up and down scrolls the page, a sideways start drags the plane in every direction', async () => {
  const { page, errors, close, center } = await openGallery({ touch: true, width: 390, height: 844, settings: { depth: 0, scale: 1 } })
  try {
    const client = await page.context().newCDPSession(page)
    const swipe = async (points) => {
      const at = ([x, y]) => [{ x: center.x + x, y: center.y + y }]
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at([0, 0]) })
      for (const point of points) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(point) })
        await page.waitForTimeout(16)
      }
      await page.waitForTimeout(200)
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    assert.deepEqual(await holes(page, 20), [])

    const before = await rest(page)
    const scroll = await page.evaluate(() => scrollY)
    await swipe([[-20, 0], [-60, 0], [-80, -40], [-80, -90]])
    const moved = shift(before, await rest(page))
    assert.ok(moved.x < -40 && moved.y < -60, JSON.stringify(moved))
    assert.equal(await page.evaluate(() => scrollY), scroll)

    await swipe([[0, -20], [0, -60], [0, -120]])
    await page.waitForFunction(from => scrollY > from + 40, scroll, { timeout: 2000 })
    assert.equal(await page.evaluate(() => window.clicks), 0)
    await rest(page)
    await page.touchscreen.tap(center.x, center.y - 60)
    await page.waitForFunction(() => window.clicks === 1, null, { timeout: 2000 })
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('it drifts by itself, waits under the mouse, and stops off-screen or when it is removed', async () => {
  const { page, errors, close, center } = await openGallery()
  try {
    await page.evaluate(() => window.remco.set({ drift: 80, smoothing: 0.1 }))
    const start = await page.evaluate(() => window.items()[0].x)
    await page.waitForFunction(from => Math.abs(window.items()[0].x - from) > 5, start, { timeout: 2000 })
    await page.mouse.move(center.x, center.y)
    await rest(page)
    await page.mouse.move(2, 2)
    await page.waitForFunction(async () => {
      const before = window.items()[0].x
      await new Promise(resolve => setTimeout(resolve, 100))
      return window.items()[0].x !== before
    }, null, { timeout: 2000 })
    await page.evaluate(() => scrollTo(0, 0))
    await asleep(page)

    // Removed in the middle of a drag.
    await page.evaluate(() => gallery.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.mouse.move(center.x, center.y)
    await page.mouse.down()
    await page.mouse.move(center.x + 100, center.y + 40, { steps: 5 })
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(selector => !document.querySelector(selector), ROOT, { timeout: 2000 })
    await page.mouse.move(center.x, center.y)
    await page.mouse.up()
    await asleep(page)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('settings respond when they change', async () => {
  const { page, close, center } = await openGallery({ settings: { itemWidth: 200, gap: 10 } })
  try {
    assert.equal((await rest(page))[0].width, 200)
    await page.evaluate(settings => window.remco.set({ ...settings, itemWidth: 320, gap: 60, label: 'Prints' }), STILL)
    await page.waitForFunction(() => window.items()[0].width === 320, null, { timeout: 2000 })
    await rest(page)
    assert.deepEqual(await holes(page, 60), [])
    assert.equal(await page.locator(ROOT).getAttribute('aria-label'), 'Prints')

    // Depth: the columns no longer move by the same distance.
    await page.evaluate(settings => window.remco.set({ ...settings, depth: 0.5, scale: 0.8 }), STILL)
    const before = await rest(page)
    await page.mouse.move(center.x, center.y)
    await page.mouse.down()
    await page.mouse.move(center.x, center.y - 200, { steps: 8 })
    await page.waitForFunction(() => new DOMMatrix(getComputedStyle(gallery.querySelector('.remco-infinite-gallery__plane')).transform).a < 0.98, null, { timeout: 2000 })
    assert.deepEqual(await holes(page, 20), [])
    await page.waitForTimeout(250)
    await page.mouse.up()
    const after = await rest(page)
    const distances = new Set(after.map((item, i) => Math.round((item.y - before[i].y) / 20)))
    assert.ok(distances.size > 1, [...distances].join())
  } finally { await close() }
})

test('reduced motion: no drift and no glide, but you can still drag', async () => {
  const { page, close, center } = await openGallery({ reducedMotion: true, settings: { drift: 80, smoothing: 2 } })
  try {
    const before = await rest(page)
    await page.mouse.move(center.x, center.y)
    await page.mouse.down()
    await page.mouse.move(center.x + 100, center.y, { steps: 5 })
    await page.mouse.up()
    const moved = shift(before, await rest(page))
    assert.ok(moved.x > 70 && moved.x <= 100, JSON.stringify(moved))
    await page.mouse.move(2, 2)
    await asleep(page)
  } finally { await close() }
})

test('pictures that arrive, grow or leave later get a place', async () => {
  const { page, errors, close } = await openItem('infinite-gallery')
  try {
    await page.evaluate(async (component) => {
      const main = await (await fetch('/main.js')).text()
      const { createApp, h, ref } = await import(main.match(/from\s*"([^"]*vue[^"]*)"/)[1])
      const { default: Gallery } = await import(`/@fs${component}`)
      window.remco.show(false)
      window.heights = ref([])
      const root = document.createElement('div')
      root.id = 'late'
      document.body.prepend(root)
      createApp({ render: () => h(Gallery, { drift: 0 }, () => window.heights.value.map((height, key) =>
        h('figure', { key, style: { height: `${height}px` } }))) }).mount(root)
      scrollTo(0, 0)
      window.gallery = root.firstElementChild
      window.items = () => [...gallery.querySelectorAll('figure')].map(element => element.getBoundingClientRect().toJSON())
    }, COMPONENT)
    for (const heights of [[0, 0], [300, 200], [300, 200, 420], [90]]) {
      await page.evaluate((value) => { window.heights.value = value }, heights)
      await rest(page)
      const all = await page.evaluate(() => window.items())
      assert.ok(all.length >= heights.length && all.length <= 300, `${all.length} pictures`)
      if (heights[0] > 0) assert.deepEqual(await holes(page, 20), [], heights.join())
    }
    assert.deepEqual(errors, [])
  } finally { await close() }
})
