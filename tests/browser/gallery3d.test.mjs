import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo with the gallery in the middle of the screen. */
async function openGallery(options) {
  const item = await openItem('gallery3d', options)
  const { page } = item
  page.setDefaultTimeout(6000)
  try {
    await page.evaluate(() => {
      // Phones lay the page out at their own width, as on a real website.
      document.head.insertAdjacentHTML('beforeend', '<meta name="viewport" content="width=device-width">')
      window.root = document.querySelector('.remco-gallery3d')
      window.slides = [...document.querySelector('.remco-gallery3d__track').children]
      window.front = () => window.slides.findIndex(slide => slide.getAttribute('aria-current') === 'true')
      window.clicks = 0
      document.addEventListener('click', (event) => {
        if (event.target.closest('.remco-gallery3d a')) window.clicks++
        event.preventDefault()
      })
      window.root.scrollIntoView({ block: 'center' })
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
    })
    const box = await page.locator('.remco-gallery3d').boundingBox()
    return { ...item, x: box.x + box.width / 2, y: box.y + box.height * 0.4 }
  } catch (error) {
    await item.close()
    throw error
  }
}

const front = page => page.evaluate(() => window.front())
const waitForFront = (page, index) => page.waitForFunction(wanted => window.front() === wanted, index, { timeout: 4000 })

/** Waits until nothing moves. Returns how far the front slide is from the middle, in px. */
const rest = page => page.evaluate(() => new Promise((resolve) => {
  let previous
  let still = 0
  const timer = setInterval(() => {
    const now = window.slides.map(slide => slide.style.transform).join()
    still = now === previous ? still + 1 : 0
    previous = now
    if (still < 6) return
    clearInterval(timer)
    const outer = window.root.getBoundingClientRect()
    const inner = window.slides[Math.max(0, window.front())].getBoundingClientRect()
    resolve(Math.abs(inner.left + inner.width / 2 - outer.left - outer.width / 2))
  }, 30)
}))

const framesDuring = (page, ms) => page.evaluate(async (wait) => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, wait))
  return window.frameCount - before
}, ms)

async function drag(page, x, y, distance) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + distance, y, { steps: 8 })
}

// Several pages at once, because most of the time is spent waiting for slides to settle.
describe('gallery3d', { concurrency: 4 }, () => {
  test('all slides are in the server HTML, as an ordinary row', async () => {
    const html = await renderOnServer('gallery3d')
    assert.equal(html.match(/<figure/g)?.length, 8)
    assert.doesNotMatch(html, /remco-gallery3d--3d|visibility:\s*hidden|opacity:\s*0[;"]/)
  })

  test('slides stand on a curve: turned and darker with distance, and no frames at rest', async () => {
    const { page, errors, close } = await openGallery()
    try {
      await waitForFront(page, 0)
      assert.ok(await rest(page) < 1)
      const [first, second, third] = await page.evaluate(() => window.slides.slice(0, 3).map(({ style }) => ({
        turn: Math.abs(Number(style.transform.match(/rotateY\((-?[\d.]+)/)?.[1])),
        light: Number(style.filter.match(/[\d.]+/)?.[0] ?? 1),
      })))
      assert.equal(first.turn, 0)
      assert.equal(first.light, 1)
      assert.ok(second.turn > 10 && third.turn > second.turn, `${second.turn} ${third.turn}`)
      assert.ok(second.light < 1 && third.light < second.light)
      assert.equal(await framesDuring(page, 200), 0)
      assert.deepEqual(errors, [])
    } finally { await close() }
  })

  test('dragging turns the gallery, it settles on a slide, and it goes round', async () => {
    const { page, close, x, y } = await openGallery()
    try {
      await waitForFront(page, 0)
      await drag(page, x, y, -260)
      await rest(page)
      await page.mouse.up()
      assert.ok(await rest(page) < 1, 'a slide is exactly in the middle')
      assert.equal(await front(page), 1)
      await page.locator('.remco-gallery3d').focus()
      await page.keyboard.press('Home')
      await waitForFront(page, 0)
      await rest(page)
      // Too short to reach the next slide, but quick: it rolls on. From the first slide back to the last ones.
      await drag(page, x, y, 120)
      await page.mouse.up()
      await page.waitForFunction(() => window.front() > 2)
      assert.ok(await rest(page) < 1)
    } finally { await close() }
  })

  test('a click follows a link, a drag that starts on it does not', async () => {
    const { page, close } = await openGallery()
    try {
      await waitForFront(page, 0)
      await rest(page)
      const link = await page.locator('.remco-gallery3d__track > [aria-current] a').boundingBox()
      const at = [link.x + link.width / 2, link.y + link.height / 2]
      await page.mouse.click(...at)
      assert.equal(await page.evaluate(() => window.clicks), 1)
      await drag(page, ...at, -200)
      await page.mouse.move(...at, { steps: 5 })
      await page.mouse.up()
      await rest(page)
      assert.equal(await page.evaluate(() => window.clicks), 1)
      // Enter on a link still works after a drag.
      await page.locator('.remco-gallery3d__track > [aria-current] a').focus()
      await page.keyboard.press('Enter')
      assert.equal(await page.evaluate(() => window.clicks), 2)
    } finally { await close() }
  })

  test('a click on a slide at the side brings it to the front', async () => {
    const { page, close } = await openGallery()
    try {
      await waitForFront(page, 0)
      await rest(page)
      const box = await page.evaluate(() => window.slides[1].getBoundingClientRect().toJSON())
      await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.4)
      await waitForFront(page, 1)
    } finally { await close() }
  })

  test('arrow keys, and Tab brings every slide to the front in order', async () => {
    const { page, close } = await openGallery({ settings: { radius: 500 } })
    try {
      await waitForFront(page, 0)
      await page.locator('.remco-gallery3d').focus()
      await page.keyboard.press('ArrowRight')
      await waitForFront(page, 1)
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('ArrowLeft')
      await waitForFront(page, 7)
      await page.keyboard.press('Home')
      await waitForFront(page, 0)
      await rest(page)
      assert.ok(await page.evaluate(() => window.slides.some(slide => getComputedStyle(slide).visibility === 'hidden')), 'slides at the back are hidden')
      // Without waiting in between: quick typing may not skip a slide.
      for (let index = 0; index < 8; index++) {
        await page.keyboard.press('Tab')
        assert.equal(await page.evaluate(() => window.slides.findIndex(slide => slide.contains(document.activeElement))), index)
      }
      await waitForFront(page, 7)
      assert.ok(await rest(page) < 1)
      await page.keyboard.press('ArrowLeft')
      await waitForFront(page, 6)
    } finally { await close() }
  })

  test('scrolling sideways moves the slides, scrolling down moves the page', async () => {
    const { page, close, x, y } = await openGallery()
    try {
      await waitForFront(page, 0)
      await page.mouse.move(x, y)
      await page.mouse.wheel(300, 0)
      await waitForFront(page, 1)
      assert.ok(await rest(page) < 1)
      const before = await page.evaluate(() => scrollY)
      await page.mouse.wheel(0, 200)
      await page.waitForFunction(from => scrollY > from + 100, before)
      assert.equal(await front(page), 1)
    } finally { await close() }
  })

  test('touch: a sideways swipe turns the gallery, a vertical one scrolls the page', async () => {
    const { page, close, x, y } = await openGallery({ touch: true, width: 390, height: 844 })
    try {
      await waitForFront(page, 0)
      const client = await page.context().newCDPSession(page)
      const swipe = async (dx, dy) => {
        const at = part => [{ x: x + dx * part, y: y + dy * part }]
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
        for (let i = 1; i <= 8; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 8) })
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      const before = await page.evaluate(() => scrollY)
      await swipe(0, -200)
      await page.waitForFunction(from => scrollY > from + 80, before)
      assert.equal(await front(page), 0)
      await page.evaluate(() => window.root.scrollIntoView({ block: 'center' }))
      await rest(page)
      await swipe(-170, 0)
      await page.waitForFunction(() => window.front() > 0)
      assert.ok(await rest(page) < 1)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    } finally { await close() }
  })

  test('autoplay moves on, and waits for the mouse, the keyboard and the paused setting', async () => {
    const { page, close, x, y } = await openGallery({ settings: { autoplay: 0.4, smoothing: 0.2 } })
    try {
      const stays = async (why) => {
        await rest(page)
        const index = await front(page)
        await page.waitForTimeout(700)
        assert.equal(await front(page), index, why)
      }
      const moves = async () => {
        const index = await front(page)
        await page.waitForFunction(from => window.front() !== from, index, { timeout: 3000 })
      }
      await moves()
      await page.mouse.move(x, y)
      await stays('hover')
      await page.mouse.move(2, 2)
      await moves()
      await page.locator('.remco-gallery3d').focus()
      await stays('focus')
      await page.evaluate(() => document.activeElement.blur())
      await moves()
      await page.evaluate(() => window.remco.set({ autoplay: 0.4, smoothing: 0.2, paused: true }))
      await stays('paused')
    } finally { await close() }
  })

  test('settings respond when they change', async () => {
    const { page, close } = await openGallery()
    try {
      await waitForFront(page, 0)
      const read = () => page.evaluate(() => {
        const { transform, filter } = window.slides[1].style
        const numbers = transform.match(/-?[\d.]+(?=px|deg)/g).map(Number)
        return { x: numbers[0], y: numbers[1], z: numbers[2], turn: numbers[3], filter, width: window.slides[1].offsetWidth }
      })
      const settings = { slideWidth: 200, gap: 40, radius: 600, dim: 0, tilt: 0, curve: 'out', perspective: 800 }
      await page.evaluate(value => window.remco.set(value), settings)
      await page.waitForFunction(() => window.slides[1].offsetWidth === 200)
      await rest(page)
      const out = await read()
      assert.ok(Math.abs(Math.abs(out.turn) - 240 / 600 * 180 / Math.PI) < 0.1, `${out.turn}`)
      assert.ok(out.z < 0)
      assert.equal(Math.abs(out.y), 0)
      assert.equal(out.filter, '')
      assert.equal(await page.evaluate(() => getComputedStyle(window.root).perspective), '800px')
      await page.evaluate(value => window.remco.set({ ...value, curve: 'in', tilt: 20 }), settings)
      await rest(page)
      const inside = await read()
      assert.ok(inside.z > 0 && inside.y < 0 && Math.sign(inside.turn) === -Math.sign(out.turn))
    } finally { await close() }
  })

  test('reduced motion: a plain row you can scroll, also when it is switched on halfway', async () => {
    const { page, errors, close } = await openGallery({ reducedMotion: true, settings: { autoplay: 0.3 } })
    try {
      const flat = () => page.evaluate(() => window.slides.every(({ style }) => !style.transform && !style.visibility && !style.opacity && !style.filter)
        && window.root.scrollWidth > window.root.clientWidth
        && getComputedStyle(window.root).overflowX === 'auto')
      assert.equal(await flat(), true)
      assert.equal(await framesDuring(page, 400), 0)
      // Your own buttons (next and previous) still work, and the counter follows.
      await page.getByRole('button', { name: 'Next print' }).click()
      await page.getByText('2 / 8').waitFor({ timeout: 2000 })
      assert.ok(await page.evaluate(() => window.root.scrollLeft) > 0)
      await page.getByRole('button', { name: 'Previous print' }).click()
      await page.getByText('1 / 8').waitFor({ timeout: 2000 })
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await waitForFront(page, 0)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.waitForFunction(() => window.front() === -1)
      assert.equal(await flat(), true)
      assert.deepEqual(errors, [])
    } finally { await close() }
  })

  test('slides can be added and removed', async () => {
    const { page, close } = await openGallery()
    try {
      await waitForFront(page, 0)
      await page.evaluate(() => {
        for (const slide of window.slides.splice(3)) slide.remove()
      })
      await page.locator('.remco-gallery3d').focus()
      await page.keyboard.press('End')
      await waitForFront(page, 2)
      await page.keyboard.press('ArrowRight')
      await waitForFront(page, 0)
    } finally { await close() }
  })

  test('off-screen it stands still, and unmounting halfway leaves nothing running', async () => {
    const { page, errors, close } = await openGallery({ settings: { smoothing: 3, autoplay: 0.3 } })
    try {
      await page.waitForFunction(() => window.front() !== 0)
      await page.evaluate(() => scrollTo(0, 0))
      await page.waitForTimeout(150)
      assert.equal(await framesDuring(page, 500), 0)
      await page.evaluate(() => window.root.scrollIntoView({ block: 'center' }))
      const index = await front(page)
      await page.waitForFunction(from => window.front() !== from, index)
      await page.evaluate(() => window.remco.show(false))
      await page.waitForFunction(() => !document.querySelector('.remco-gallery3d'))
      assert.equal(await framesDuring(page, 500), 0)
      assert.deepEqual(errors, [])
    } finally { await close() }
  })
})
