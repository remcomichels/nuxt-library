import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const COMPONENT = join(import.meta.dirname, '../../library/cursor/Cursor.vue')
const DOT = '.remco-cursor__dot'

let item
let page

before(async () => {
  item = await openItem('cursor')
  page = item.page
  // As wide as in the docs, so there is page around the content.
  await page.addStyleTag({ content: 'main { width: 700px; margin: auto }' })
})
after(() => item?.close())

beforeEach(async () => {
  await page.mouse.move(2, 2)
  await page.evaluate(async () => {
    window.remco.set(undefined)
    window.remco.show(false)
    await new Promise(requestAnimationFrame)
    window.remco.show(true)
    await new Promise(requestAnimationFrame)
    document.querySelector('main').scrollIntoView({ block: 'center' })
  })
})

const middleOf = async (target, selector) => {
  const box = await target.locator(selector).first().boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const hover = async (target, selector) => {
  const { x, y } = await middleOf(target, selector)
  await target.mouse.move(x, y, { steps: 3 })
  return { x, y }
}
/** Waits until the dot is drawn at this point with about this diameter. */
const dotIs = (target, { x, y, min = 0, max = Infinity }) => target.waitForFunction(({ x, y, min, max, DOT }) => {
  const box = document.querySelector(DOT)?.getBoundingClientRect()
  return box && box.width >= min && box.width <= max
    && Math.abs(box.x + box.width / 2 - x) < 1 && Math.abs(box.y + box.height / 2 - y) < 1
}, { x, y, min, max, DOT }, { timeout: 4000 })
const dotIsGone = target => target.waitForFunction(DOT => !(document.querySelector(DOT)?.getBoundingClientRect().width > 0.5), DOT, { timeout: 4000 })
const nativeCursor = (target, selector) => target.locator(selector).first().evaluate(element => getComputedStyle(element).cursor)

/** Mounts the component without content, as in a layout. */
const mountOnPage = props => page.evaluate(async ({ COMPONENT, props }) => {
  // The component has to run on the same copy of Vue as the page.
  const source = await (await fetch('/main.js')).text()
  const { createApp, h } = await import(source.match(/["']([^"']*\/vue[^"']*\.js[^"']*)["']/)[1])
  const { default: Cursor } = await import(`/@fs${COMPONENT}`)
  window.remco.show(false)
  document.body.insertAdjacentHTML('beforeend', '<div id="site" style="position:fixed;inset:0;background:#234"><a href="#x" style="position:absolute;left:200px;top:200px;width:100px;height:40px">Link</a><input style="position:absolute;left:200px;top:400px"><div id="layout"></div></div>')
  const app = createApp({ render: () => h(Cursor, props) })
  app.mount('#layout')
  window.removeSite = () => { app.unmount(); document.querySelector('#site').remove() }
}, { COMPONENT, props })

test('the server sends the content, without a cursor', async () => {
  const html = await renderOnServer('cursor')
  assert.match(html, /data-cursor="View"/)
  assert.match(html, /<input/)
  assert.doesNotMatch(html, /remco-cursor__dot/)
})

test('it trails the pointer, grows on buttons and shows the word', async () => {
  const link = await hover(page, 'main button:not([data-cursor])')
  await dotIs(page, { ...link, min: 40 })
  const view = await hover(page, '[data-cursor="View"]')
  const behind = await page.locator(DOT).evaluate(dot => dot.getBoundingClientRect().y + dot.getBoundingClientRect().height / 2)
  assert.ok(Math.abs(behind - view.y) > 5, 'it follows with a delay')
  await dotIs(page, { ...view, min: 40 })
  await page.waitForFunction(() => {
    const word = document.querySelector('.remco-cursor__word')
    return word.textContent.trim() === 'View' && getComputedStyle(word).opacity === '1'
  })
  assert.equal(await page.locator('.remco-cursor__layer').getAttribute('aria-hidden'), 'true')
})

test('settings respond live and a long word fits in the dot', async () => {
  const point = await hover(page, '[data-cursor="View"]')
  await dotIs(page, { ...point, min: 60 })
  await page.evaluate(() => window.remco.set({ size: 30, hoverScale: 5, blend: false }))
  await dotIs(page, { ...point, min: 149, max: 151 })
  assert.equal(await page.locator('.remco-cursor__layer').evaluate(layer => getComputedStyle(layer).mixBlendMode), 'normal')

  await page.evaluate(() => {
    window.remco.set({ size: 10, hoverScale: 2 })
    document.querySelector('[data-cursor="View"]').dataset.cursor = 'Read the whole case study'
  })
  await page.mouse.move(point.x + 1, point.y)
  await page.waitForFunction((DOT) => {
    const word = document.querySelector('.remco-cursor__word').getBoundingClientRect()
    const dot = document.querySelector(DOT).getBoundingClientRect()
    return word.width > 50 && dot.width >= Math.hypot(word.width, word.height)
  }, DOT)
})

test('it only works inside its content and never blocks a click', async () => {
  const point = await hover(page, 'main button')
  await dotIs(page, { ...point, min: 20 })
  const clicked = page.evaluate(() => new Promise(resolve => document.querySelector('main button').addEventListener('click', () => resolve(true), { once: true })))
  await page.mouse.click(point.x, point.y)
  assert.equal(await clicked, true)
  await page.mouse.move(2, 2)
  await dotIsGone(page)
})

test('hideNative hides the native cursor, except in text fields and outside', async () => {
  await hover(page, 'main button')
  assert.notEqual(await nativeCursor(page, 'main button'), 'none', 'visible by default')
  await page.evaluate(() => window.remco.set({ hideNative: true }))
  await page.waitForFunction(() => getComputedStyle(document.querySelector('main button')).cursor === 'none')
  await hover(page, 'main input')
  await dotIsGone(page)
  assert.equal(await nativeCursor(page, 'main input'), 'text')
  await hover(page, 'main button')
  await page.mouse.move(2, 2)
  await dotIsGone(page)
  assert.notEqual(await nativeCursor(page, 'main button'), 'none')
})

test('without content it covers the page, and unmounting restores everything', async () => {
  await mountOnPage({ hideNative: true })
  await page.mouse.move(600, 300)
  await dotIs(page, { x: 600, y: 300, min: 10, max: 20 })
  assert.equal(await nativeCursor(page, 'body'), 'none')
  await page.mouse.move(250, 220)
  await dotIs(page, { x: 250, y: 220, min: 40 })
  assert.equal(await nativeCursor(page, '#site a'), 'none')
  await hover(page, '#site input')
  await dotIsGone(page)
  assert.equal(await nativeCursor(page, '#site input'), 'text')

  // A transformed parent moves the origin of position: fixed.
  await page.evaluate(() => { document.querySelector('#layout').style.transform = 'translate(80px, 50px)' })
  await page.mouse.move(600, 300)
  await dotIs(page, { x: 600, y: 300, min: 10 })

  await page.evaluate(() => window.removeSite())
  assert.notEqual(await nativeCursor(page, 'body'), 'none')
})

test('it stops when the pointer rests and leaves nothing running', async () => {
  const framesDuring = async (action) => {
    await page.evaluate(() => {
      window.frames_ = 0
      window.raf_ ??= window.requestAnimationFrame
      window.requestAnimationFrame = callback => window.raf_.call(window, (now) => { window.frames_++; callback(now) })
    })
    await action()
    await page.waitForTimeout(150)
    return page.evaluate(() => {
      window.requestAnimationFrame = window.raf_
      return window.frames_
    })
  }
  const point = await hover(page, 'main button')
  await dotIs(page, { ...point, min: 20 })
  await page.waitForTimeout(400)
  assert.equal(await framesDuring(async () => {}), 0, 'at rest')

  await page.mouse.move(point.x + 60, point.y)
  await page.evaluate(() => window.remco.show(false))
  await page.waitForTimeout(50)
  assert.equal(await framesDuring(() => page.mouse.move(point.x, point.y)), 0, 'after unmounting')
  assert.equal(await page.locator('[class*="remco-cursor"]').count(), 0)
  assert.deepEqual(item.errors, [])
})

test('reduced motion and touch keep the content and the native cursor', async () => {
  await page.evaluate(() => window.remco.set({ hideNative: true }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await hover(page, 'main button')
  assert.equal(await page.locator(DOT).count(), 0)
  assert.notEqual(await nativeCursor(page, 'main button'), 'none')
  assert.ok(await page.locator('[data-cursor="View"]').isVisible())
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForSelector(DOT, { state: 'attached' })

  const phone = await openItem('cursor', { touch: true, width: 390 })
  try {
    assert.equal(await phone.page.locator(DOT).count(), 0)
    assert.equal(await phone.page.locator('[data-cursor="View"]').count(), 1)
    assert.deepEqual(phone.errors, [])
  } finally {
    await phone.close()
  }
})

test('smoothing is the time the dot needs to catch up: 0 follows exactly, 2 trails far behind', async () => {
  // How far the dot still is from the pointer, a moment after a jump.
  const distanceAfterJump = async (smoothing) => {
    await page.evaluate(smoothing => window.remco.set({ smoothing }), smoothing)
    const { x, y } = await middleOf(page, '.remco-cursor')
    await page.mouse.move(x, y)
    await dotIs(page, { x, y })
    await page.mouse.move(x + 200, y)
    await page.waitForTimeout(100)
    const box = await page.locator(DOT).boundingBox()
    return x + 200 - (box.x + box.width / 2)
  }
  assert.ok(await distanceAfterJump(0) < 1)
  assert.ok(await distanceAfterJump(2) > 100)
})

test('the native cursor returns in a modal dialog, which covers the dot', async () => {
  await page.evaluate(() => window.remco.set({ hideNative: true }))
  await hover(page, '.remco-cursor .row')
  await page.waitForFunction(DOT => document.querySelector(DOT).getBoundingClientRect().width > 0.5, DOT)
  await page.evaluate(() => {
    const dialog = document.createElement('dialog')
    dialog.id = 'modal'
    dialog.innerHTML = '<p style="width:300px;height:200px">Hello</p>'
    document.querySelector('.remco-cursor').append(dialog)
    dialog.showModal()
  })
  try {
    await hover(page, '#modal p')
    await dotIsGone(page)
    assert.notEqual(await nativeCursor(page, '#modal p'), 'none')
  } finally {
    await page.evaluate(() => document.querySelector('#modal').remove())
  }
})
