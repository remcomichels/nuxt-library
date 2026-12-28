import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

let item
before(async () => { item = await openItem('scroll-progress') })
after(() => item?.close())

/** How full the bar is, 0 to 1. */
const filled = () => new DOMMatrix(getComputedStyle(document.querySelector('.remco-scroll-progress__fill')).transform).a

/** Scrolls until this share of the article has passed the middle of the screen. */
const scrollArticle = (page, share) => page.evaluate((share) => {
  const { top, height } = document.querySelector('.remco-scroll-progress').getBoundingClientRect()
  scrollTo(0, scrollY + top + height * share - innerHeight / 2)
}, share)

const waitFilled = (page, expected) => page.waitForFunction(
  ([read, expected]) => Math.abs(new Function(`return (${read})()`)() - expected) < 0.01,
  [filled.toString(), expected],
  { timeout: 3000 },
)

test('server HTML has the content and an empty bar', async () => {
  const html = await renderOnServer('scroll-progress')
  assert.match(html, /<article/)
  assert.match(html, /remco-scroll-progress__bar[^>]*aria-hidden="true"/)
})

test('the bar follows the content, and so does the slot', async () => {
  const { page } = item
  assert.equal(await page.evaluate(filled), 0)
  for (const share of [0.25, 0.5, 1]) {
    await scrollArticle(page, share)
    await waitFilled(page, share)
  }
  await scrollArticle(page, 0.4)
  await page.waitForFunction(() => /^(39|40|41)%$/.test(document.querySelector('[data-percent]').textContent.trim()))
})

test('the bar is hidden while the content is off-screen', async () => {
  const { page } = item
  const hidden = () => getComputedStyle(document.querySelector('.remco-scroll-progress__bar')).opacity === '0'
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForFunction(hidden)
  await scrollArticle(page, 0.5)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.remco-scroll-progress__bar')).opacity === '1')
})

test('settings respond live', async () => {
  const { page } = item
  await scrollArticle(page, 0.5)
  await waitFilled(page, 0.5)
  await page.evaluate(() => remco.set({ position: 'bottom', readingLine: 100 }))
  await page.waitForFunction(() => {
    const { bottom } = document.querySelector('.remco-scroll-progress__bar').getBoundingClientRect()
    return Math.round(bottom) === innerHeight
  })
  assert.ok(await page.waitForFunction(`(${filled})() > 0.55`))
  await page.evaluate(() => remco.set({ showBar: false }))
  await page.waitForFunction(() => !document.querySelector('.remco-scroll-progress__bar'))
  await page.evaluate(() => remco.set({}))
  await waitFilled(page, 0.5)
})

test('the other looks show the same progress', async () => {
  const { page } = item
  const set = async (settings) => {
    await page.evaluate(settings => remco.set({ smoothing: 0, ...settings }), settings)
    await scrollArticle(page, 0.2)
    await scrollArticle(page, 0.5)
    await page.waitForTimeout(100)
  }
  const box = selector => page.evaluate((selector) => {
    const { left, top, right, bottom, width, height } = document.querySelector(selector).getBoundingClientRect()
    return { left, top, right: document.documentElement.clientWidth - right, bottom: innerHeight - bottom, width, height }
  }, selector)

  await set({ position: 'left' })
  const line = await box('.remco-scroll-progress__fill')
  assert.equal(line.left, 0)
  assert.ok(line.width === 4 && Math.abs(line.height - 450) < 5, JSON.stringify(line))

  await set({ look: 'ring', position: 'bottom' })
  const ring = await box('.remco-scroll-progress__bar')
  assert.deepEqual([ring.width, ring.height, ring.right, ring.bottom], [64, 64, 24, 24])
  assert.ok(Math.abs(await page.evaluate(() => Number(document.querySelector('.remco-scroll-progress__fill').style.getPropertyValue('--progress'))) - 0.5) < 0.01)

  await set({ look: 'number', position: 'left' })
  const number = await box('.remco-scroll-progress__bar')
  assert.deepEqual([number.left, number.bottom], [24, 24])
  assert.match(await page.locator('.remco-scroll-progress__text').textContent(), /^(49|50|51)%$/)

  await set({ segments: 4 })
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.remco-scroll-progress__bar')).maskImage), /repeating-linear-gradient/)
  // And back: the bar is as it was.
  await set({})
  await waitFilled(page, 0.5)
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.remco-scroll-progress__bar')).maskImage), 'none')
  await page.evaluate(() => remco.set({}))
})

test('without content it follows the whole page', async () => {
  const { page } = item
  // The article is the only content, so without it the component has no height.
  await page.evaluate(() => { document.querySelector('article').style.display = 'none' })
  for (const share of [0, 0.5, 1]) {
    await page.evaluate(share => scrollTo(0, share * (document.documentElement.scrollHeight - innerHeight)), share)
    await waitFilled(page, share)
  }
  await page.evaluate(() => { document.querySelector('article').style.display = '' })
})

test('reduced motion: the bar still works, but does not glide', async () => {
  const { page, errors, close } = await openItem('scroll-progress', { reducedMotion: true, settings: { smoothing: 1 } })
  try {
    assert.ok(await page.locator('article').isVisible())
    await scrollArticle(page, 0.6)
    // Two frames: with a smoothing of 1 second it would still be near 0.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    assert.ok(Math.abs(await page.evaluate(filled) - 0.6) < 0.01)
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})

test('rests when settled, and unmounting leaves nothing running', async () => {
  const { page, errors } = item
  await page.evaluate(() => {
    window.frames_ = 0
    const original = window.requestAnimationFrame
    window.requestAnimationFrame = callback => { window.frames_++; return original.call(window, callback) }
  })
  await scrollArticle(page, 0.3)
  await waitFilled(page, 0.3)
  await page.waitForTimeout(700)
  await page.evaluate(() => { window.frames_ = 0 })
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(() => window.frames_), 0)

  // Unmount in the middle of a glide.
  await page.evaluate(() => { scrollBy(0, 400) })
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(100)
  await page.evaluate(() => { window.frames_ = 0; scrollBy(0, -300); dispatchEvent(new Event('resize')) })
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(() => window.frames_), 0)
  assert.equal(await page.locator('.remco-scroll-progress').count(), 0)
  assert.deepEqual(errors, [])
})
