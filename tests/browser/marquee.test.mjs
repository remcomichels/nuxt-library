import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const COMPONENT = join(import.meta.dirname, '../../library/marquee/Marquee.vue')
const STRIP = '.remco-marquee__strip'
let item

const showDemo = page => page.evaluate(() => {
  document.querySelector('.remco-marquee').scrollIntoView({ block: 'center', behavior: 'instant' })
})

/** Average speed of the first strip in px/s (negative is left), while scrolling `scrollBy` px per frame. */
const speedOf = (page, { ms = 300, scrollBy = 0 } = {}) => page.evaluate(({ selector, ms, scrollBy }) => new Promise((resolve) => {
  const strip = document.querySelector(selector)
  const loop = strip.firstElementChild.getBoundingClientRect().width
  const position = () => new DOMMatrix(getComputedStyle(strip).transform).e
  const begin = performance.now()
  let last = position()
  let travelled = 0
  requestAnimationFrame(function step() {
    window.scrollBy({ top: scrollBy, behavior: 'instant' })
    const now = position()
    let moved = now - last
    if (Math.abs(moved) > loop / 2) moved -= Math.sign(moved) * loop // it wrapped around
    travelled += moved
    last = now
    const elapsed = performance.now() - begin
    if (elapsed < ms) requestAnimationFrame(step)
    else resolve(travelled / elapsed * 1000)
  })
}), { selector: STRIP, ms, scrollBy })

/** Mounts a marquee with one link as content, at the top of the page. `window.word` changes the text. */
const mountWord = (page, word, props = {}) => page.evaluate(async ({ component, word, props }) => {
  const main = await (await fetch('/main.js')).text()
  const { createApp, h, ref } = await import(main.match(/from\s*"([^"]*vue[^"]*)"/)[1])
  const { default: Marquee } = await import(`/@fs${component}`)
  window.remco.show(false)
  window.word = ref(word)
  const root = document.createElement('div')
  root.id = 'word'
  document.body.prepend(root)
  createApp({ render: () => h(Marquee, props, () => h('a', { href: '#' }, window.word.value)) }).mount(root)
  scrollTo(0, 0)
}, { component: COMPONENT, word, props })

/** Empty space between the edges of the strip and the edges of its container, over `ms`. */
const largestGap = (page, ms) => page.evaluate(ms => new Promise((resolve) => {
  const box = document.querySelector('#word .remco-marquee')
  const strip = box.firstElementChild
  const begin = performance.now()
  let gap = 0
  requestAnimationFrame(function step() {
    const outer = box.getBoundingClientRect()
    const inner = strip.getBoundingClientRect()
    gap = Math.max(gap, inner.left - outer.left, outer.right - inner.right)
    if (performance.now() - begin < ms) requestAnimationFrame(step)
    else resolve(gap)
  })
}), ms)

const isFilled = page => page.waitForFunction(() => {
  const box = document.querySelector('#word .remco-marquee')
  const { width } = box.querySelector('.remco-marquee__copy').getBoundingClientRect()
  return width > 0 && box.firstElementChild.getBoundingClientRect().width >= box.clientWidth + width - 1
})

before(async () => {
  item = await openItem('marquee', { settings: { speed: 200 } })
  await showDemo(item.page)
})
after(() => item?.close())

test('the server HTML has the content, readable once', async () => {
  const html = await renderOnServer('marquee')
  assert.match(html, /Identity/)
  assert.doesNotMatch(html, /remco-marquee__copy"[^>]*aria-hidden="true"/)
})

test('it moves at the given speed, and settings respond live', async () => {
  const { page } = item
  await page.waitForTimeout(500)
  const left = await speedOf(page)
  assert.ok(left < -160 && left > -240, `expected about -200 px/s, got ${left}`)
  await page.evaluate(() => remco.set({ speed: 100, direction: 'right' }))
  await page.waitForTimeout(700)
  const right = await speedOf(page)
  assert.ok(right > 75 && right < 125, `expected about 100 px/s, got ${right}`)
})

test('scrolling speeds it up and turns it around', async () => {
  const { page } = item
  await page.evaluate(() => remco.set({ speed: 50 }))
  await showDemo(page)
  await page.waitForTimeout(700)
  const down = await speedOf(page, { scrollBy: 8, ms: 400 })
  assert.ok(down < -80, `scrolling down should boost it to the left, got ${down}`)
  await speedOf(page, { scrollBy: -8, ms: 300 })
  await page.waitForTimeout(700)
  const afterUp = await speedOf(page)
  assert.ok(afterUp > 35 && afterUp < 65, `scrolling up should turn it around, got ${afterUp}`)

  await page.evaluate(() => remco.set({ speed: 50, scrollBoost: 1, flipOnScroll: false }))
  await page.waitForTimeout(700)
  const steady = await speedOf(page, { scrollBy: -4, ms: 300 })
  assert.ok(steady < -35 && steady > -65, `without boost and flip it should stay at -50, got ${steady}`)
})

test('pauseOnHover stops it under the mouse', async () => {
  const { page } = item
  await page.evaluate(() => remco.set({ speed: 100, pauseOnHover: true }))
  await showDemo(page)
  const box = await page.locator('.remco-marquee').first().boundingBox()
  await page.mouse.move(box.x + 50, box.y + box.height / 2)
  await page.waitForTimeout(900)
  assert.ok(Math.abs(await speedOf(page)) < 3)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(700)
  assert.ok(Math.abs(await speedOf(page)) > 70)
})

test('nothing runs off-screen or after unmounting', async () => {
  const { page, errors } = item
  const framesRequested = () => page.evaluate(() => new Promise((resolve) => {
    const original = window.requestAnimationFrame
    let count = 0
    window.requestAnimationFrame = (callback) => { count++; return original(callback) }
    setTimeout(() => { window.requestAnimationFrame = original; resolve(count) }, 250)
  }))
  assert.ok(await framesRequested() > 5)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(300)
  assert.equal(await framesRequested(), 0)
  await showDemo(page)
  await page.waitForTimeout(300)
  assert.ok(await framesRequested() > 5)
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(100)
  assert.equal(await framesRequested(), 0)
  assert.equal(await page.locator('.remco-marquee').count(), 0)
  assert.deepEqual(errors, [])
})

test('one short word fills a 2560px screen without a gap', async () => {
  const { page, errors, close } = await openItem('marquee', { width: 2560 })
  try {
    await mountWord(page, 'Hi', { speed: 400 })
    await isFilled(page)
    assert.ok(await largestGap(page, 600) <= 0.5)
    const copies = await page.locator('#word .remco-marquee__copy').evaluateAll(all => all.map(copy => copy.inert && copy.ariaHidden === 'true'))
    assert.equal(copies.filter(hidden => !hidden).length, 1, 'only one copy is readable')

    // Shorter content, then a longer text on a small screen, then a wide screen again.
    await page.evaluate(() => { window.word.value = 'I' })
    await isFilled(page)
    assert.ok(await largestGap(page, 200) <= 0.5)
    await page.setViewportSize({ width: 390, height: 800 })
    await page.evaluate(() => { window.word.value = 'A long sentence. '.repeat(40) })
    await page.waitForFunction(() => document.querySelectorAll('#word .remco-marquee__copy').length === 2)
    assert.ok(await largestGap(page, 200) <= 0.5)
    await page.evaluate(() => { window.word.value = '' })
    await page.setViewportSize({ width: 2560, height: 800 })
    await page.evaluate(() => { window.word.value = 'Hi' })
    await isFilled(page)
    assert.ok(await largestGap(page, 200) <= 0.5)

    // Tabbing to the link waits for the visitor and shows the link.
    await page.evaluate(() => { window.word.value = 'A long sentence. '.repeat(40) })
    await page.waitForTimeout(600)
    await page.keyboard.press('Tab')
    await page.waitForTimeout(900)
    const link = () => page.locator('#word a').first().evaluate(el => el.getBoundingClientRect().left)
    const position = await link()
    await page.waitForTimeout(200)
    assert.ok(position >= -1 && position < 2560)
    assert.ok(Math.abs(await link() - position) < 1)
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})

test('reduced motion shows the content without movement', async () => {
  const { page, errors, close } = await openItem('marquee', { settings: { speed: 200 }, reducedMotion: true, width: 390 })
  try {
    await showDemo(page)
    assert.ok(await page.getByText('Identity').first().isVisible())
    assert.equal(await speedOf(page, { scrollBy: 3 }), 0)
    // Content wider than the screen can still be reached, by scrolling sideways.
    await mountWord(page, 'A long sentence. '.repeat(10))
    await page.waitForFunction(() => {
      const box = document.querySelector('#word .remco-marquee')
      box.scrollLeft = 1e6
      return box.scrollLeft > 0
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.waitForFunction(() => document.querySelector('#word .remco-marquee').scrollLeft === 0)
    await page.waitForTimeout(500)
    assert.ok(await speedOf(page) < -10, 'it starts moving when the preference changes')
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})
