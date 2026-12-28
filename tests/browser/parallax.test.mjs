import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const FRAME = '.remco-parallax'

/** Distances in px for the first frame: its place on screen and how far the content sticks out. */
const look = page => page.evaluate((selector) => {
  const frame = document.querySelector(selector).getBoundingClientRect()
  const content = document.querySelector(`${selector}__content`).getBoundingClientRect()
  return {
    height: frame.height,
    above: frame.top - content.top,
    below: content.bottom - frame.bottom,
    drift: (content.top + content.bottom - frame.top - frame.bottom) / 2,
  }
}, FRAME)

/** Scroll until the first frame's centre is at `position` of the screen: 0 = top, 1 = bottom. */
const scrollFrameTo = (page, position) => page.evaluate(([selector, position]) => {
  const { top, height } = document.querySelector(selector).getBoundingClientRect()
  scrollBy(0, top + height / 2 - innerHeight * position)
}, [FRAME, position])

const settle = page => page.evaluate(() => new Promise((resolve) => {
  let frames = 0
  requestAnimationFrame(function step() { ++frames < 6 ? requestAnimationFrame(step) : resolve() })
}))

/** How many animation frames the page itself asks for during 300 ms. */
const framesRequested = page => page.evaluate(async () => {
  const original = window.requestAnimationFrame
  let count = 0
  window.requestAnimationFrame = callback => { count++; return original(callback) }
  await new Promise(resolve => setTimeout(resolve, 300))
  window.requestAnimationFrame = original
  return count
})

let item
before(async () => { item = await openItem('parallax') })
after(() => item?.close())

test('the server HTML has the content', async () => {
  const html = await renderOnServer('parallax')
  assert.match(html, /remco-parallax__content[^>]*>.*<svg/s)
  assert.doesNotMatch(html, /opacity:\s*0|visibility:\s*hidden/)
})

test('the content moves slower than the page, by `amount` percent each way', async () => {
  const { page } = item
  await scrollFrameTo(page, 0.9)
  await settle(page)
  const low = await look(page)
  await scrollFrameTo(page, 0.5)
  await settle(page)
  const middle = await look(page)
  await scrollFrameTo(page, 0.1)
  await settle(page)
  const high = await look(page)

  // The page moved up, so slower content ends up lower inside its frame.
  assert.ok(low.drift < -5 && high.drift > 5, `${low.drift} → ${high.drift}`)
  assert.ok(Math.abs(middle.drift) < 1, `centred halfway, got ${middle.drift}`)
  assert.ok(high.drift <= high.height * 0.05 + 0.5)
  // Scaled just enough: 5% of spare height on each side, no more.
  assert.ok(Math.abs(middle.above - middle.height * 0.05) < 1)
})

test('an empty edge never shows, at any scroll position or setting', async () => {
  const { page } = item
  for (const settings of [{}, { amount: 20 }, { amount: -20 }, { amount: 20, smoothing: 1 }, { amount: 20, direction: 'horizontal' }, { amount: 10, zoom: 50 }, { amount: 0, zoom: -50 }, { amount: 20, layers: true, zoom: 20 }]) {
    await page.evaluate(value => remco.set(value), settings)
    const worst = await page.evaluate(async () => {
      const frames = [...document.querySelectorAll('.remco-parallax')]
      const bottom = document.documentElement.scrollHeight - innerHeight
      let gap = -Infinity
      const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
      // Down in steps, then a few big jumps.
      const stops = Array.from({ length: 61 }, (_, i) => bottom * i / 60)
      for (const stop of [...stops, bottom * 0.3, bottom * 0.7, 0, bottom * 0.5]) {
        scrollTo(0, stop)
        for (let i = 0; i < 2; i++) {
          await nextFrame()
          for (const frame of frames) {
            const outer = frame.getBoundingClientRect()
            const content = frame.firstElementChild
            for (const part of content.matches('.is-layered') ? content.children : [content]) {
              const inner = part.getBoundingClientRect()
              gap = Math.max(gap, inner.top - outer.top, outer.bottom - inner.bottom, inner.left - outer.left, outer.right - inner.right)
            }
          }
        }
      }
      return gap
    })
    assert.ok(worst < 0.1, `${JSON.stringify(settings)}: gap of ${worst}px`)
  }
  await page.evaluate(() => remco.set({}))
})

test('smoothing makes the content trail behind and then catch up', async () => {
  const { page } = item
  await page.evaluate(() => remco.set({ amount: 20, smoothing: 1 }))
  await scrollFrameTo(page, 0.7)
  await page.waitForTimeout(1500)
  await scrollFrameTo(page, 0.3)
  await settle(page)
  const early = (await look(page)).drift
  await page.waitForTimeout(1500)
  const late = (await look(page)).drift
  assert.ok(late > 10 && early < late - 10, `${early} → ${late}`)
  await page.evaluate(() => remco.set({}))
})

test('sideways, zoom and layers', async () => {
  const { page } = item
  /** Middle and width of an element inside the first frame, compared with the frame. */
  const measure = async (settings, position, part = '') => {
    await page.evaluate(value => remco.set(value), settings)
    await settle(page)
    await scrollFrameTo(page, position)
    await settle(page)
    return page.evaluate(([selector, part]) => {
      const frame = document.querySelector(selector).getBoundingClientRect()
      const box = document.querySelector(`${selector}__content ${part}`).getBoundingClientRect()
      return { x: (box.left + box.right - frame.left - frame.right) / 2, y: (box.top + box.bottom - frame.top - frame.bottom) / 2, size: box.width / frame.width }
    }, [FRAME, part])
  }
  const sideways = { amount: 15, direction: 'horizontal' }
  const [low, high] = [await measure(sideways, 0.8), await measure(sideways, 0.2)]
  assert.ok(low.x < -10 && high.x > 10, `${low.x} → ${high.x}`)
  assert.ok(Math.abs(low.y) < 0.5 && Math.abs(high.y) < 0.5)

  assert.ok((await measure({ amount: 0, zoom: 40 }, 0.2)).size > (await measure({ amount: 0, zoom: 40 }, 0.8)).size + 0.1)
  assert.ok((await measure({ amount: 0, zoom: -40 }, 0.2)).size < (await measure({ amount: 0, zoom: -40 }, 0.8)).size - 0.1)

  const layers = { amount: 20, layers: true }
  const count = await (await measure(layers, 0.2), page.locator(`${FRAME}__content > *`).count())
  const drifts = []
  for (let layer = 1; layer <= count; layer++) drifts.push((await measure(layers, 0.2, `> :nth-child(${layer})`)).y)
  assert.ok(count > 2 && drifts[0] > 20, `${drifts}`)
  for (let i = 1; i < count; i++) assert.ok(drifts[i] < drifts[i - 1] - 5, `${drifts}`)
  assert.ok(Math.abs(drifts.at(-1)) < 0.5)

  // Nothing of these stays behind.
  const { size, x } = await measure({}, 0.5)
  assert.ok(Math.abs(size - 1.1) < 0.005 && Math.abs(x) < 0.5, `${size} ${x}`)
})

test('it rests while off-screen, and unmounting leaves nothing running', async () => {
  const { page, errors } = item
  await scrollFrameTo(page, 0.5)
  await settle(page)
  assert.ok(await framesRequested(page) > 0, 'runs on screen')
  await page.evaluate(() => scrollTo(0, 0))
  await settle(page)
  assert.equal(await framesRequested(page), 0, 'rests off-screen')

  await scrollFrameTo(page, 0.5)
  await settle(page)
  await page.evaluate(() => remco.show(false))
  await settle(page)
  assert.equal(await page.locator(FRAME).count(), 0)
  assert.equal(await framesRequested(page), 0, 'rests after unmounting')
  await page.evaluate(() => remco.show(true))
  await scrollFrameTo(page, 0.2)
  await settle(page)
  assert.ok((await look(page)).drift > 1, 'works again after mounting again')
  assert.deepEqual(errors, [])
})

test('reduced motion shows the content without scaling or moving it, also when it changes', async () => {
  const { page, errors, close } = await openItem('parallax', { reducedMotion: true, width: 390, height: 800 })
  try {
    for (const position of [0.8, 0.5, 0.2]) {
      await scrollFrameTo(page, position)
      await settle(page)
      const { above, below, height } = await look(page)
      assert.ok(height > 100)
      assert.ok(Math.abs(above) < 0.1 && Math.abs(below) < 0.1, `${above} ${below}`)
    }
    assert.equal(await framesRequested(page), 0)

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await settle(page)
    assert.ok((await look(page)).drift > 1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await settle(page)
    assert.ok(Math.abs((await look(page)).drift) < 0.1)
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})
