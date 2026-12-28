import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo with the first card in the middle of the screen. */
async function openCards(options) {
  const item = await openItem('modal-cards', options)
  try {
    item.page.setDefaultTimeout(4000)
    if (options?.touch) {
      await item.page.evaluate(() => {
        document.head.insertAdjacentHTML('beforeend', '<meta name="viewport" content="width=device-width">')
      })
      await item.page.waitForFunction(width => innerWidth === width, options.width)
    }
    await item.page.evaluate(() => {
      document.querySelector('.remco-modal-cards').scrollIntoView({ block: 'center' })
    })
    return { ...item, card: item.page.locator('.remco-modal-cards__card').first(), dialog: item.page.locator('dialog').first() }
  } catch (error) {
    await item.close()
    throw error
  }
}

const opened = page => page.waitForFunction(() => document.querySelector('dialog[open]')
  && document.getAnimations().length === 0, null, { timeout: 4000 })
const closed = page => page.waitForFunction(() => !document.querySelector('dialog[open]')
  && document.getAnimations().length === 0, null, { timeout: 4000 })

/** Waits until something moves, then holds it at `progress` of its duration. */
const holdAt = (page, progress) => page.evaluate((part) => {
  const animations = document.getAnimations()
  for (const animation of animations) {
    animation.pause()
    animation.currentTime = animation.effect.getComputedTiming().duration * part
  }
  return animations.length
}, progress)
const letGo = page => page.evaluate(() => document.getAnimations().forEach(animation => animation.play()))

/** What the visitor sees of the first panel: its box after clip-path. */
const visibleBox = page => page.evaluate(() => {
  const panel = document.querySelector('.remco-modal-cards__panel')
  const { transform, clipPath } = getComputedStyle(panel)
  const matrix = new DOMMatrix(transform)
  const sides = clipPath.match(/inset\(([^)]*?)(?: round|\))/)[1].split(' ').map(parseFloat)
  const [top, right = top, bottom = top, left = right] = sides
  const rect = panel.getBoundingClientRect()
  return {
    x: rect.x + left * matrix.a,
    y: rect.y + top * matrix.a,
    width: rect.width - (left + right) * matrix.a,
    height: rect.height - (top + bottom) * matrix.a,
    stretched: Math.abs(matrix.a - matrix.d) > 0.0001 || matrix.b !== 0,
  }
})

function assertSameBox(actual, expected, message, margin = 2) {
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(Math.abs(actual[key] - expected[key]) <= margin, `${message}: ${key} is ${actual[key]}, expected ${expected[key]}`)
  }
}

test('card and details are in the server HTML, with a name for the button and the dialog', async () => {
  const html = await renderOnServer('modal-cards')
  assert.match(html, /Halden Line[\s\S]*wet quay/)
  assert.match(html, /<dialog[^>]*aria-label="Halden Line"/)
  assert.match(html, /<button[^>]*aria-label="Halden Line"[^>]*aria-haspopup="dialog"|<button[^>]*aria-haspopup="dialog"[^>]*aria-label="Halden Line"/)
  assert.doesNotMatch(html, /<dialog[^>]* open/)
})

test('without JavaScript the details are readable in the page', async () => {
  const { page, close } = await openCards()
  try {
    // The page itself needs JavaScript, so freeze its HTML and CSS and load that without.
    const html = await page.evaluate(() => {
      for (const script of document.querySelectorAll('script')) script.remove()
      return document.documentElement.outerHTML
    })
    const context = await page.context().browser().newContext({ javaScriptEnabled: false })
    const plain = await context.newPage()
    await plain.setContent(html)
    assert.ok(await plain.locator('dialog').first().getByRole('heading').first().isVisible())
    assert.equal(await plain.locator('.remco-modal-cards__close').first().isVisible(), false)
  } finally { await close() }
})

test('grows out of the card without stretching, and shrinks back into it', async () => {
  const { page, errors, close, card, dialog } = await openCards({ settings: { duration: 1.5 } })
  try {
    const place = await card.boundingBox()
    await card.click()
    assert.ok(await holdAt(page, 0) > 0, 'it moves')
    assertSameBox(await visibleBox(page), place, 'starts on the card')
    await holdAt(page, 0.2)
    const middle = await visibleBox(page)
    assert.equal(middle.stretched, false)
    assert.ok(middle.width > place.width, 'is growing')
    await letGo(page)
    await opened(page)
    assert.ok(await dialog.evaluate(el => el.matches(':modal')))
    assert.equal(await card.evaluate(el => getComputedStyle(el).opacity), '0', 'the card has left its place')

    await page.keyboard.press('Escape')
    await holdAt(page, 0.9999)
    assertSameBox(await visibleBox(page), place, 'ends on the card')
    await letGo(page)
    await closed(page)
    assert.equal(await card.evaluate(el => getComputedStyle(el).opacity), '1')
    assert.equal(await page.locator('.remco-modal-cards__ghost > *').count(), 0, 'the copy is gone')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('keyboard: opens with Enter, keeps focus inside, gives focus back', async () => {
  const { page, close } = await openCards({ settings: { duration: 0.2 } })
  try {
    const trigger = page.locator('.remco-modal-cards__trigger').first()
    await trigger.focus()
    await page.keyboard.press('Enter')
    await opened(page)
    for (let i = 0; i < 6; i++) {
      // Tab may pass the browser's own buttons (body), but never the page behind.
      assert.ok(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('dialog[open]')))
      await page.keyboard.press('Tab')
    }
    await page.keyboard.press('Escape')
    await closed(page)
    assert.ok(await trigger.evaluate(el => el === document.activeElement))
  } finally { await close() }
})

test('the close button shows its focus after a key press, not after a click', async () => {
  const { page, close, card } = await openCards({ settings: { duration: 0.1 } })
  try {
    const outline = () => page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)
    await card.click()
    await opened(page)
    assert.equal(await outline(), 'none')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await page.evaluate(() => document.activeElement.className.includes('__close')), true)
    assert.equal(await outline(), 'solid')
    await page.keyboard.press('Escape')
    await closed(page)
    await page.keyboard.press('Enter')
    await opened(page)
    assert.equal(await outline(), 'solid')
  } finally { await close() }
})

test('closes with the button, the backdrop and close() from the slot, not with a click inside', async () => {
  const { page, close, card, dialog } = await openCards({ settings: { duration: 0.1 } })
  try {
    const ways = [
      () => dialog.getByRole('button', { name: 'Close', exact: true }).click(),
      () => page.mouse.click(8, 8),
      () => dialog.getByRole('button', { name: 'Back to all work' }).click(),
    ]
    for (const way of ways) {
      await card.click()
      await opened(page)
      await dialog.getByRole('heading').first().click()
      assert.ok(await dialog.evaluate(el => el.open))
      await way()
      await closed(page)
    }
  } finally { await close() }
})

test('the page cannot scroll while open and gets its own styles back', async () => {
  const { page, close, card } = await openCards({ settings: { duration: 0.1 } })
  try {
    await page.evaluate(() => { document.body.style.overflow = 'visible' })
    const scrollY = await page.evaluate(() => window.scrollY)
    await card.click()
    await opened(page)
    await page.mouse.move(8, 8)
    await page.mouse.wheel(0, 600)
    await page.waitForTimeout(200)
    assert.equal(await page.evaluate(() => window.scrollY), scrollY)
    await page.keyboard.press('Escape')
    await closed(page)
    assert.deepEqual(await page.evaluate(() => [document.body.style.overflow, document.documentElement.style.scrollbarGutter]), ['visible', ''])
    await page.mouse.wheel(0, 200)
    await page.waitForFunction(y => window.scrollY !== y, scrollY, { timeout: 2000 })
  } finally { await close() }
})

test('nothing shifts when the scrollbar takes up space', async () => {
  const { page: hidden, close } = await openCards()
  // Playwright hides scrollbars, so this needs a browser of its own.
  const browser = await chromium.launch({ channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, reducedMotion: 'reduce' })
    await page.goto(hidden.url())
    await page.addStyleTag({ content: '::-webkit-scrollbar { width: 16px }' })
    const card = page.locator('.remco-modal-cards__card').first()
    const measure = () => page.evaluate(() => {
      const { x, width } = document.querySelector('.remco-modal-cards').getBoundingClientRect()
      return { x, width }
    })
    await card.scrollIntoViewIfNeeded()
    const before = await measure()
    assert.equal(await page.evaluate(() => document.documentElement.clientWidth), 984, 'there is a scrollbar')
    await card.click()
    await page.waitForSelector('dialog[open]')
    assert.deepEqual(await measure(), before)
    await page.keyboard.press('Escape')
    await closed(page)
    assert.deepEqual(await measure(), before)

    // A browser without scrollbar-gutter.
    await page.addStyleTag({ content: 'html { scrollbar-gutter: auto !important }' })
    await card.click()
    await page.waitForSelector('dialog[open]')
    assert.deepEqual(await measure(), before)
  } finally {
    await browser.close()
    await close()
  }
})

test('can turn around halfway, in both directions, without a jump', async () => {
  const { page, errors, close, card } = await openCards({ settings: { duration: 1.5 } })
  try {
    await card.click()
    await holdAt(page, 0.15)
    const opening = await visibleBox(page)
    await page.keyboard.press('Escape')
    await holdAt(page, 0)
    assertSameBox(await visibleBox(page), opening, 'closing starts where opening was')
    await holdAt(page, 0.05)
    const closing = await visibleBox(page)
    await page.mouse.click(closing.x + closing.width / 2, closing.y + closing.height / 2)
    await holdAt(page, 0)
    assertSameBox(await visibleBox(page), closing, 'opening starts where closing was')
    await letGo(page)
    await opened(page)
    assert.equal(await page.evaluate(() => document.querySelectorAll('dialog[open]').length), 1)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('a double click on the card opens it and leaves it open', async () => {
  const { page, close } = await openCards({ settings: { duration: 0.3 } })
  try {
    // The last card sits at the side, so the panel moves away from the mouse.
    const last = page.locator('.remco-modal-cards__card').last()
    await last.scrollIntoViewIfNeeded()
    const box = await last.boundingBox()
    await page.mouse.dblclick(box.x + box.width - 4, box.y + box.height - 4)
    await opened(page)
  } finally { await close() }
})

test('finds the card again after the page scrolled and the window changed size', async () => {
  const { page, close, card } = await openCards({ settings: { duration: 1 } })
  try {
    await card.click()
    await opened(page)
    await page.evaluate(() => window.scrollBy(0, 90))
    await page.setViewportSize({ width: 700, height: 800 })
    await page.waitForFunction(() => innerWidth === 700)
    await page.waitForTimeout(300) // the page behind is still moving to its new size
    const place = await card.boundingBox()
    await page.keyboard.press('Escape')
    await holdAt(page, 0.9999)
    assertSameBox(await visibleBox(page), place, 'ends on the new place')
    // Resizing now would leave it in the wrong place, so it finishes at once.
    await page.setViewportSize({ width: 900, height: 800 })
    await closed(page)
  } finally { await close() }
})

test('settings respond while open', async () => {
  const { page, close, card } = await openCards({ settings: { duration: 0.1 } })
  try {
    await card.click()
    await opened(page)
    await page.evaluate(() => window.remco.set({ maxWidth: 520, radius: 3, backdrop: 0.25, closeLabel: 'Sluiten', duration: 2, ease: 'nonsense' }))
    await page.waitForFunction(() => document.querySelector('.remco-modal-cards__panel').offsetWidth === 520)
    assert.match(await page.locator('.remco-modal-cards__panel').first().evaluate(el => getComputedStyle(el).clipPath), /round 3px/)
    assert.equal(await page.locator('.remco-modal-cards__backdrop').first().evaluate(el => getComputedStyle(el).opacity), '0.25')
    await page.getByRole('button', { name: 'Sluiten' }).click()
    assert.ok(await page.evaluate(() => document.getAnimations()[0].effect.getComputedTiming().duration) > 1500)
  } finally { await close() }
})

test('reduced motion: opens and closes at once', async () => {
  const { page, errors, close, card, dialog } = await openCards({ reducedMotion: true, settings: { duration: 2 } })
  try {
    await card.click()
    assert.equal(await dialog.evaluate(el => el.getAnimations({ subtree: true }).length), 0)
    assert.ok(await dialog.getByRole('heading').first().isVisible())
    await page.keyboard.press('Escape')
    await closed(page)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('touch: fits a phone, and long details scroll inside', async () => {
  const { page, close, card } = await openCards({ touch: true, width: 390, height: 700, settings: { duration: 0.1 } })
  try {
    await card.tap()
    await opened(page)
    const panel = await page.locator('.remco-modal-cards__panel').first().boundingBox()
    assert.ok(panel.x >= 0 && panel.x + panel.width <= 390 && panel.y >= 0 && panel.y + panel.height <= 700, JSON.stringify(panel))
    assert.ok(await page.locator('.remco-modal-cards__details').first().evaluate((el) => {
      el.scrollTop = 100
      return el.scrollTop === 100
    }))
  } finally { await close() }
})

test('unmounting mid-movement leaves the page as it was', async () => {
  const { page, errors, close, card } = await openCards({ settings: { duration: 2 } })
  try {
    await card.click()
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-modal-cards'))
    assert.deepEqual(await page.evaluate(() => [
      document.getAnimations().length, document.querySelectorAll('dialog').length,
      document.body.style.overflow, document.documentElement.style.overflow, document.documentElement.style.scrollbarGutter,
      document.documentElement.style.paddingRight,
    ]), [0, 0, '', '', '', ''])
    await page.evaluate(() => window.dispatchEvent(new Event('resize')))
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('its own scrollbar: in the middle right, follows the details, grows on hover and can be dragged', async () => {
  const { page, errors, close, card } = await openCards({ settings: { duration: 0.1 }, width: 1200, height: 800 })
  try {
    await card.click()
    await opened(page)
    const box = selector => page.locator(`dialog[open] ${selector}`).boundingBox()
    const top = () => page.evaluate(() => document.querySelector('dialog[open] .remco-modal-cards__details').scrollTop)
    const end = await page.evaluate(() => {
      const details = document.querySelector('dialog[open] .remco-modal-cards__details')
      const height = details.scrollHeight
      details.lastElementChild.style.display = 'none'
      const without = details.scrollHeight
      details.lastElementChild.style.display = ''
      return without === height ? height - details.clientHeight : `the bar adds ${height - without}`
    })
    assert.equal(typeof end, 'number', String(end))
    const panel = await box('.remco-modal-cards__panel')
    const track = await box('.track')
    const thumb = await box('.thumb')
    assert.ok(Math.abs(track.height - 160) < 1, `20vh is ${track.height}`)
    assert.ok(Math.abs(track.y + track.height / 2 - panel.y - panel.height / 2) < 1, 'in the middle')
    const gap = panel.x + panel.width - track.x - track.width
    assert.ok(gap >= 8 && gap <= 20, `a bit off the side: ${gap}`)
    assert.ok(Math.abs(thumb.y - track.y) < 1, 'starts at the top')

    await page.mouse.move(track.x + 2, track.y + 10)
    await page.waitForTimeout(500)
    assert.ok((await box('.track')).width >= track.width * 2, 'grows on hover')

    // Halfway the free part of the track is halfway the details.
    await page.mouse.down()
    await page.mouse.move(track.x + 40, track.y + 10 + (track.height - thumb.height) / 2, { steps: 5 })
    assert.ok(Math.abs(await top() - end / 2) < 6, `${await top()} of ${end}`)
    await page.mouse.move(track.x + 40, track.y + 900)
    assert.ok(Math.abs(await top() - end) < 1)
    const low = await box('.thumb')
    assert.ok(Math.abs(low.y + low.height - track.y - track.height) < 1, 'the thumb ends at the bottom')
    await page.mouse.up()

    // The wheel works on top of it, and a press on the track goes there.
    await page.mouse.move(track.x + 2, track.y + 80)
    await page.mouse.wheel(0, -100)
    await page.waitForFunction(end => document.querySelector('dialog[open] .remco-modal-cards__details').scrollTop < end - 40, end)
    await page.mouse.click(track.x + 2, track.y + 3)
    await page.waitForFunction(() => document.querySelector('dialog[open] .remco-modal-cards__details').scrollTop === 0)
    assert.ok(await page.evaluate(() => !!document.querySelector('dialog[open]')), 'still open')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('no scrollbar when everything fits', async () => {
  const { page, close, card } = await openCards({ settings: { duration: 0.1 }, width: 1200, height: 800 })
  try {
    await page.evaluate(() => { document.querySelector('dialog .story').style.display = 'none' })
    await card.click()
    await opened(page)
    assert.equal(await page.locator('dialog[open] .track').isVisible(), false)
    await page.evaluate(() => { document.querySelector('dialog .story').style.display = '' })
    await page.locator('dialog[open] .track').waitFor({ state: 'visible' })
  } finally { await close() }
})

test('the details open where you want: on the side, below or over the whole screen', async () => {
  const { page, errors, close, card } = await openCards()
  try {
    for (const [place, expected] of [
      ['right', { left: 1440 - 560, right: 1440, top: 0, bottom: 900 }],
      ['full', { left: 0, right: 1440, top: 0, bottom: 900 }],
      ['bottom', { left: (1440 - 560) / 2, right: (1440 + 560) / 2, bottom: 900 }],
    ]) {
      await page.evaluate(value => window.remco.set({ place: value, maxWidth: 560, blur: 10 }), place)
      await card.click()
      await opened(page)
      const box = await page.evaluate(() => document.querySelector('dialog[open] .remco-modal-cards__panel').getBoundingClientRect().toJSON())
      for (const [side, value] of Object.entries(expected)) assert.ok(Math.abs(box[side] - value) < 1, `${place} ${side}: ${box[side]}`)
      const corners = await page.evaluate(() => document.querySelector('dialog[open] .remco-modal-cards__panel').style.clipPath)
      assert.match(corners, { right: /24px 0px 0px( 24px)?/, full: /inset\(0px( round 0px)?\)/, bottom: /24px 24px 0px/ }[place])
      assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('dialog[open] .remco-modal-cards__veil')).backdropFilter), /blur\(10px\)/)
      await page.keyboard.press('Escape')
      await closed(page)
    }
    assert.deepEqual(errors, [])
  } finally { await close() }
})

/** Where the picture and the title of card `index` are: on the page, or in the moving details. */
const sharedBoxes = (page, index, where) => page.evaluate(([index, where]) => {
  const root = document.querySelectorAll('.remco-modal-cards')[index].querySelector(where)
  const box = ({ x, y, width, height }) => ({ x, y, width, height })
  const title = document.createRange()
  title.selectNodeContents(root.querySelector('h2, h3'))
  return { picture: box(root.querySelector('svg.art').getBoundingClientRect()), title: box(title.getClientRects()[0]) }
}, [index, where])

for (const place of ['center', 'right', 'bottom', 'full']) {
  test(`the picture and the title travel between card and details without a jump: ${place}`, async () => {
    const { page, errors, close } = await openCards({ settings: { place, duration: 1.5 } })
    try {
      for (const index of [0, 1]) {
        const card = page.locator('.remco-modal-cards__card').nth(index)
        await card.evaluate(el => el.scrollIntoView({ block: 'center' }))
        const onCard = await sharedBoxes(page, index, '.remco-modal-cards__card')
        const inDetails = () => sharedBoxes(page, index, '.remco-modal-cards__details')
        const same = (actual, expected, message) => {
          for (const part of ['picture', 'title']) assertSameBox(actual[part], expected[part], `card ${index}, ${part} ${message}`, 2)
        }
        /** Small steps: no step may be much larger than the way divided by the steps. */
        const travel = async (from, to, message) => {
          const steps = 20
          const way = part => Math.max(...['x', 'y', 'width', 'height'].map(key => Math.abs(to[part][key] - from[part][key])))
          let last = from
          for (let i = 1; i <= steps; i++) {
            await page.evaluate((way) => {
              for (const animation of document.getAnimations()) {
                animation.effect.updateTiming({ easing: 'linear' })
                animation.pause()
                animation.currentTime = animation.effect.getComputedTiming().duration * way
              }
            }, i / steps * 0.9999)
            const now = await inDetails()
            for (const part of ['picture', 'title']) for (const key of ['x', 'y', 'width', 'height']) {
              const step = Math.abs(now[part][key] - last[part][key])
              assert.ok(step <= way(part) / steps * 4 + 2, `card ${index}, ${message}, step ${i}: ${part} ${key} jumps ${step}`)
            }
            last = now
          }
          same(last, to, message)
        }

        await card.click()
        await holdAt(page, 0)
        same(await inDetails(), onCard, 'start on the card')
        await letGo(page)
        await opened(page)
        const open = await inDetails()
        await page.keyboard.press('Escape')
        await holdAt(page, 0)
        same(await inDetails(), open, 'closing starts where it was')
        await travel(open, onCard, 'closing')
        await letGo(page)
        await closed(page)

        await card.click()
        await holdAt(page, 0)
        await travel(onCard, open, 'opening')
        await letGo(page)
        await opened(page)
        // Also after scrolling down in the details.
        await page.evaluate(() => { document.querySelector('dialog[open] .remco-modal-cards__details').scrollTop = 300 })
        await page.keyboard.press('Escape')
        await holdAt(page, 0.9999)
        same(await inDetails(), onCard, 'end on the card after scrolling')
        await letGo(page)
        await closed(page)
      }
      assert.deepEqual(errors, [])
    } finally { await close() }
  })
}
