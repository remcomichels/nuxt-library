import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const FLOATS = '.remco-float'

// In the page: drift(i) is how far a float is from its own place, framesPerSecond
// counts frame requests, largestStep is the biggest move between two frames.
async function open(options) {
  const item = await openItem('float', options)
  await item.page.evaluate((selector) => {
    window.drift = (index = 0) => {
      const { translate, rotate } = document.querySelectorAll(selector)[index].style
      const [x = 0, y = 0] = translate.split(' ').map(value => Number.parseFloat(value) || 0)
      return { x, y, rotate: Number.parseFloat(rotate) || 0 }
    }
    const request = window.requestAnimationFrame.bind(window)
    window.requests = 0
    window.requestAnimationFrame = (callback) => { window.requests++; return request(callback) }
    window.requestsDuring = async (ms) => {
      const from = window.requests
      await new Promise(resolve => setTimeout(resolve, ms))
      return window.requests - from
    }
    window.record = ms => new Promise((resolve) => {
      const positions = []
      const begin = performance.now()
      request(function step(now) {
        positions.push(window.drift())
        if (now - begin < ms) request(step)
        else resolve(positions)
      })
    })
  }, FLOATS)
  return item
}

const showDemo = page => page.evaluate(() => scrollTo(0, innerHeight * 1.2))
const isMoving = page => page.waitForFunction(() => Math.hypot(window.drift().x, window.drift().y) > 2)
const largestStep = positions => Math.max(...positions.slice(1).map((now, i) =>
  Math.hypot(now.x - positions[i].x, now.y - positions[i].y)))

let item
before(async () => { item = await open() })
after(() => item?.close())

test('the server sends the content, in its own place', async () => {
  const html = await renderOnServer('float')
  assert.match(html, /remco-float/)
  assert.match(html, /still/)
  assert.doesNotMatch(html, /translate|rotate:/)
})

test('waits while off-screen, then starts from its own place without a jump', async () => {
  const { page } = item
  assert.equal(await page.evaluate(() => window.requestsDuring(200)), 0)
  assert.deepEqual(await page.evaluate(() => window.drift()), { x: 0, y: 0, rotate: 0 })
  await showDemo(page)
  const start = await page.evaluate(() => window.record(1500))
  assert.ok(start.some(({ x, y }) => Math.hypot(x, y) > 2), 'it moves')
  assert.ok(largestStep(start) < 3, `largest step ${largestStep(start)}px`)
})

test('floats with different seeds move differently', async () => {
  const [first, second] = await item.page.evaluate(() => [window.drift(0), window.drift(1)])
  assert.notDeepEqual(first, second)
})

test('settings change live, stay within their distance and do not jump', async () => {
  const { page } = item
  await page.evaluate(() => window.remco.set({ x: 60, y: 0, rotate: 0, speed: 3, seed: 8 }))
  const positions = await page.evaluate(() => window.record(3500))
  assert.ok(largestStep(positions) < 15, `largest step ${largestStep(positions)}px`)
  const settled = positions.slice(-30)
  assert.ok(positions.some(({ x }) => Math.abs(x) > 35), 'it drifts further')
  assert.ok(positions.every(({ x }) => Math.abs(x) <= 60.1))
  assert.ok(settled.every(({ y }) => Math.abs(y) < 1), 'y settles to 0')
})

test('stops when scrolled away and continues from the same place', async () => {
  const { page } = item
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForFunction(async () => await window.requestsDuring(100) === 0)
  const left = await page.evaluate(() => window.drift())
  await showDemo(page)
  const [first] = await page.evaluate(() => window.record(50))
  assert.ok(Math.abs(first.x - left.x) < 15)
  await page.waitForFunction(async () => await window.requestsDuring(100) > 0)
})

test('returns to its place when the visitor asks for less motion, and starts again after', async () => {
  const { page } = item
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const stopping = await page.evaluate(() => window.record(500))
  assert.ok(largestStep(stopping) < 15)
  await page.waitForFunction(selector => [...document.querySelectorAll(selector)].every(el => !el.getAttribute('style')), FLOATS)
  assert.equal(await page.evaluate(() => window.requestsDuring(200)), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await isMoving(page)
})

test('unmounting leaves nothing running', async () => {
  const { page, errors } = item
  await page.evaluate(() => window.remco.show(false))
  await page.waitForFunction(() => !document.querySelector('.remco-float'))
  assert.equal(await page.evaluate(() => window.requestsDuring(200)), 0)
  assert.deepEqual(errors, [])
})

test('with reduced motion the content is shown and never moves', async () => {
  const { page, errors, close } = await open({ reducedMotion: true })
  try {
    await showDemo(page)
    assert.equal(await page.evaluate(() => window.requestsDuring(400)), 0)
    assert.deepEqual(await page.evaluate(() => window.drift()), { x: 0, y: 0, rotate: 0 })
    assert.ok(await page.locator(FLOATS).first().isVisible())
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})
