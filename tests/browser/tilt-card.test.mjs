import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo with the card in the middle of the screen and the mouse outside it. */
async function openCard(options) {
  const item = await openItem('tilt-card', options)
  const { page } = item
  try {
    await page.evaluate(() => {
      document.querySelector('.remco-tilt-card').scrollIntoView({ block: 'center' })
      window.frameCount = 0
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
    })
    const box = await page.locator('.remco-tilt-card').boundingBox()
    return { ...item, moveTo: (x, y) => page.mouse.move(box.x + box.width * x, box.y + box.height * y) }
  } catch (error) {
    await item.close()
    throw error
  }
}

/** Resolves with the card's angles once it has moved and then stood still for a few frames. */
const rest = page => page.evaluate(() => new Promise((resolve) => {
  const card = document.querySelector('.remco-tilt-card__card')
  let previous
  let still = 0
  const timer = setInterval(() => {
    const { transform } = card.style
    still = transform === previous ? still + 1 : 0
    previous = transform
    if (still < 8) return
    clearInterval(timer)
    const read = name => Number(transform.match(new RegExp(`${name}\\((-?[\\d.]+)`))?.[1] ?? 0)
    resolve({ transform, x: read('rotateX'), y: read('rotateY'), scale: read('scale') })
  }, 30)
}))

const framesDuring = (page, ms) => page.evaluate(async (wait) => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, wait))
  return window.frameCount - before
}, ms)

test('the content is in the server HTML, flat and visible', async () => {
  const html = await renderOnServer('tilt-card')
  assert.match(html, /Low Tide/)
  assert.doesNotMatch(html, /rotate|opacity:\s*0|visibility/)
})

test('the card leans towards the pointer, stops its loop, and lies flat again afterwards', async () => {
  const { page, errors, close, moveTo } = await openCard()
  try {
    await moveTo(0.95, 0.05)
    const corner = await rest(page)
    assert.ok(Math.abs(corner.x - 10.8) < 0.3 && Math.abs(corner.y - 10.8) < 0.3, corner.transform)
    assert.ok(Math.abs(corner.scale - 1.02) < 0.002)
    assert.equal(await framesDuring(page, 200), 0, 'no frames while the pointer rests')

    await moveTo(0.05, 0.95)
    const opposite = await rest(page)
    assert.ok(opposite.x < -10 && opposite.y < -10, opposite.transform)

    await page.mouse.move(2, 2)
    assert.equal((await rest(page)).transform, '')
    assert.equal(await framesDuring(page, 200), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the edge does not jitter', async () => {
  const { page, close, moveTo } = await openCard({ settings: { max: 30 } })
  try {
    for (const [x, y] of [[0.004, 0.5], [0.996, 0.5], [0.5, 0.004], [0.5, 0.996]]) {
      await moveTo(x, y)
      const first = await rest(page)
      await page.waitForTimeout(150)
      assert.equal((await rest(page)).transform, first.transform)
      assert.ok(Math.max(Math.abs(first.x), Math.abs(first.y)) > 29, first.transform)
    }
  } finally { await close() }
})

test('settings respond while the pointer is on the card', async () => {
  const { page, close, moveTo } = await openCard({ settings: { glare: 0.5 } })
  try {
    await moveTo(0.95, 0.5)
    await rest(page)
    const light = page.locator('.remco-tilt-card__light')
    assert.ok(Math.abs(Number(await light.evaluate(el => el.style.opacity)) - 0.5) < 0.02)
    await page.evaluate(() => window.remco.set({ max: 25, scale: 1.1, perspective: 500, glare: 0 }))
    const after = await rest(page)
    assert.ok(after.y > 22 && Math.abs(after.scale - 1.1) < 0.002, after.transform)
    assert.equal(await page.locator('.remco-tilt-card').evaluate(el => el.style.perspective), '500px')
    assert.equal(await light.count(), 0)
  } finally { await close() }
})

test('links inside stay clickable on a tilted card', async () => {
  const { page, close } = await openCard({ settings: { max: 25 } })
  try {
    await page.evaluate(() => {
      document.querySelector('.remco-tilt-card a').addEventListener('click', (event) => {
        event.preventDefault()
        window.clicked = true
      })
    })
    // The link moves a little with the card, so aim again like a hand does.
    for (let i = 0; i < 3; i++) {
      const box = await page.locator('.remco-tilt-card a').boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await rest(page)
    }
    assert.notEqual((await rest(page)).transform, '')
    await page.mouse.down()
    await page.mouse.up()
    assert.equal(await page.evaluate(() => window.clicked), true)
  } finally { await close() }
})

test('reduced motion: content without movement, also when it is switched on halfway', async () => {
  const { page, close, moveTo } = await openCard({ reducedMotion: true })
  try {
    assert.ok(await page.getByText('Low Tide').isVisible())
    await moveTo(0.9, 0.1)
    await page.waitForTimeout(200)
    assert.equal((await rest(page)).transform, '')

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await moveTo(0.9, 0.2)
    assert.ok((await rest(page)).y > 5)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() => document.querySelector('.remco-tilt-card__card').style.transform === '')
  } finally { await close() }
})

test('touch does not tilt the card', async () => {
  const { page, close } = await openCard({ touch: true, width: 390, height: 844 })
  try {
    const box = await page.locator('.remco-tilt-card').boundingBox()
    await page.touchscreen.tap(box.x + box.width * 0.9, box.y + box.height * 0.1)
    await page.waitForTimeout(150)
    assert.equal((await rest(page)).transform, '')
  } finally { await close() }
})

test('unmounting mid-movement leaves nothing running', async () => {
  const { page, errors, close, moveTo } = await openCard({ settings: { smoothing: 1.8 } })
  try {
    await moveTo(0.9, 0.1)
    await page.waitForFunction(() => document.querySelector('.remco-tilt-card__card').style.transform !== '')
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-tilt-card'))
    assert.equal(await framesDuring(page, 200), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})
