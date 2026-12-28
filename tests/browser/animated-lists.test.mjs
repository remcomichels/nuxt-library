import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const LIST = '.remco-animated-lists'

/** Opens the demo with the list in view and the automatic messages paused. */
async function openList(options) {
  const item = await openItem('animated-lists', options)
  const { page } = item
  try {
    await page.locator('.feed').evaluate(el => el.scrollIntoView({ block: 'center' }))
    const live = page.getByRole('button', { name: 'Live' })
    if (await live.getAttribute('aria-pressed') === 'true') await live.click()
    await rest(page)
    return item
  } catch (error) {
    await item.close()
    throw error
  }
}

/** Waits until nothing in the list moves and everything that left is gone. */
const rest = page => page.waitForFunction((list) => {
  const items = [...document.querySelectorAll(`${list} > *`)]
  return items.every(item => !item.inert && item.getAnimations().length === 0)
}, LIST, { timeout: 4000 })

/** How many animations the list items have; buttons have their own transitions. */
const moving = page => page.evaluate(list => document.getAnimations().filter(({ effect }) => effect.target.parentElement?.matches(list)).length, LIST)

const press = (page, name) => page.getByRole('button', { name, exact: true }).click()

/**
 * Presses a button and looks in the same frame, before anything has moved.
 * Every animation is then stopped at `at` (0 to 1), or left running.
 */
const pressAndLook = (page, name, at = 0) => page.evaluate(async ([list, name, at]) => {
  const look = () => [...document.querySelectorAll(`${list} > *`)].map((el) => {
    const box = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return {
      id: el.dataset.id, x: box.x + box.width / 2, y: box.y + box.height / 2, width: el.offsetWidth, height: el.offsetHeight,
      opacity: Number(style.opacity), translate: style.translate, inert: el.inert,
      delay: Math.max(0, ...el.getAnimations().map(animation => animation.effect.getTiming().delay)),
      duration: Math.max(0, ...el.getAnimations().map(animation => animation.effect.getTiming().duration)),
      easing: el.getAnimations()[0]?.effect.getTiming().easing,
    }
  })
  const freeze = (to) => {
    for (const el of document.querySelectorAll(`${list} > *`)) {
      for (const animation of el.getAnimations()) {
        animation.pause()
        if (to !== undefined) animation.currentTime = animation.effect.getComputedTiming().endTime * to
      }
    }
  }
  freeze()
  const before = look()
  const button = [...document.querySelectorAll('button')].find(el => (el.ariaLabel || el.textContent.trim()) === name)
  button.click()
  await Promise.resolve()
  await new Promise(resolve => setTimeout(resolve))
  freeze(at)
  return { before, after: look() }
}, [LIST, name, at])

const near = (a, b, what, margin = 1.5) => assert.ok(Math.abs(a - b) <= margin, `${what}: ${a} is not ${b}`)
const byId = items => new Map(items.map(item => [item.id, item]))

test('the server sends a real list with all items visible', async () => {
  const html = await renderOnServer('animated-lists')
  assert.match(html, /<ul[^>]*remco-animated-lists/)
  assert.ok(html.match(/<li/g).length >= 5)
  assert.doesNotMatch(html, /opacity:\s*0|visibility|position:\s*absolute/)
})

test('reordering: every item starts at its old place and ends at its new one', async () => {
  const { page, errors, close } = await openList()
  try {
    const { before, after } = await pressAndLook(page, 'By team')
    const old = byId(before)
    assert.notDeepEqual(after.map(item => item.id), before.map(item => item.id))
    for (const item of after) {
      near(item.x, old.get(item.id).x, 'x')
      near(item.y, old.get(item.id).y, 'y')
    }
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.play()))
    await rest(page)
    const tops = await page.locator(`${LIST} > *`).evaluateAll(items => items.map(item => item.getBoundingClientRect().top))
    assert.deepEqual(tops, [...tops].sort((a, b) => a - b))
    assert.equal(await page.locator(`${LIST} > [style]`).count(), 0, 'no styles left behind')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('filtering: removed items fade where they were, the rest starts where it was', async () => {
  const { page, errors, close } = await openList()
  try {
    const { before, after } = await pressAndLook(page, 'Weather')
    const old = byId(before)
    assert.ok(after.filter(item => item.inert).length > 1)
    assert.equal(after.length, before.length)
    for (const item of after) {
      const was = old.get(item.id)
      near(item.x, was.x, 'x')
      near(item.y, was.y, 'y')
      near(item.width, was.width, 'width')
      near(item.height, was.height, 'height')
      near(item.opacity, 1, 'opacity', 0.01)
    }
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.play()))
    await rest(page)
    assert.equal(await page.locator(`${LIST} > *`).count(), after.filter(item => !item.inert).length)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('changing your mind halfway never makes an item jump or blink', async () => {
  const { page, errors, close } = await openList()
  try {
    await pressAndLook(page, 'Weather', 0.2)
    const { before, after } = await pressAndLook(page, 'All')
    // `freeze` sets the new animations to their start, so only compare new elements.
    const old = byId(before.filter(item => item.inert))
    const back = after.filter(item => old.has(item.id))
    assert.ok(back.length > 1)
    for (const item of back) {
      const was = old.get(item.id)
      assert.ok(was.opacity > 0.02 && was.opacity < 0.98, `halfway, not ${was.opacity}`)
      near(item.opacity, was.opacity, 'opacity', 0.02)
      near(item.x, was.x, 'x')
      near(item.y, was.y, 'y')
    }
    assert.equal(new Set(after.map(item => item.id)).size, after.length, 'no item is there twice')
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.play()))
    await rest(page)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('new items come from the chosen side, one after the other, and settings change live', async () => {
  const { page, errors, close } = await openList({ settings: { stagger: 0.1 } })
  try {
    await press(page, 'Weather')
    await rest(page)
    const first = await pressAndLook(page, 'All')
    const known = byId(first.before)
    const arrived = first.after.filter(item => !known.has(item.id))
    assert.ok(arrived.length > 1)
    for (const item of arrived) {
      assert.equal(item.opacity, 0)
      assert.match(item.translate, /^0px \d+px$/)
    }
    assert.ok(arrived[1].delay > arrived[0].delay)

    await page.evaluate(() => document.getAnimations().forEach(animation => animation.finish()))
    await press(page, 'Weather')
    await rest(page)
    await page.evaluate(() => window.remco.set({ from: 'left', distance: 70, duration: 0.4, stagger: 0, ease: 'linear' }))
    const second = await pressAndLook(page, 'All')
    const after = second.after.filter(item => !known.has(item.id))
    for (const item of after) {
      assert.equal(item.translate, '-70px')
      assert.deepEqual([item.delay, item.duration, item.easing], [0, 400, 'linear'])
    }
    await page.evaluate(() => {
      document.getAnimations().forEach(animation => animation.finish())
      window.remco.set({ ease: 'nonsense' })
    })
    await press(page, 'Crew')
    await rest(page)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('marking a message as done with the keyboard keeps the focus in the list', async () => {
  const { page, close } = await openList({ touch: true, width: 390, height: 844 })
  try {
    const count = await page.locator(`${LIST} > *`).count()
    const buttons = page.locator(`${LIST} button`)
    await buttons.nth(1).focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(list => document.activeElement.closest(`${list} > :not([inert])`), LIST, { timeout: 2000 })
    await rest(page)
    assert.equal(await page.locator(`${LIST} > *`).count(), count - 1)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, 'nothing sticks out')
  } finally { await close() }
})

test('reduced motion: changes show at once, also when it is switched on halfway', async () => {
  const { page, close } = await openList({ reducedMotion: true })
  try {
    const still = await pressAndLook(page, 'Weather')
    assert.ok(still.after.length < still.before.length)
    assert.ok(still.after.every(item => item.opacity === 1 && item.duration === 0))

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(() => window.remco.set({ duration: 6 }))
    await press(page, 'All')
    assert.ok(await moving(page) > 0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await rest(page)
    assert.equal(await moving(page), 0)
  } finally { await close() }
})

test('the demo only receives messages while it is on screen and motion is welcome', async () => {
  const { page, close } = await openItem('animated-lists')
  const first = () => page.locator(`${LIST} > :not([inert])`).first().getAttribute('data-id')
  try {
    // A fake clock from here on, so mount the demo again.
    await page.evaluate(() => window.remco.show(false))
    await page.clock.install()
    await page.evaluate(() => window.remco.show(true))
    const start = await first()
    await page.clock.runFor(20000)
    assert.equal(await first(), start, 'below the screen')

    await page.locator('.feed').evaluate(el => el.scrollIntoView({ block: 'center' }))
    await page.waitForFunction(() => document.querySelector('.feed').getBoundingClientRect().top < innerHeight)
    for (let i = 0; i < 20 && await first() === start; i++) await page.clock.runFor(1000)
    assert.notEqual(await first(), start)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.locator('.live[aria-pressed=false]').waitFor({ timeout: 2000 })
    const calm = await first()
    await page.clock.runFor(20000)
    assert.equal(await first(), calm, 'reduced motion')
  } finally { await close() }
})

test('unmounting halfway leaves nothing running', async () => {
  const { page, errors, close } = await openList({ settings: { duration: 3 } })
  try {
    // Removed elements drop out of getAnimations(), so hold on to the animations.
    await press(page, 'Weather')
    assert.ok(await page.evaluate((list) => {
      window.kept = [...document.querySelectorAll(`${list} > *`)].flatMap(item => item.getAnimations())
      return window.kept.length
    }, LIST) > 0)
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(list => !document.querySelector(list), LIST)
    assert.ok(await page.evaluate(() => window.kept.every(animation => animation.playState === 'idle')))
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('the server sends the same list as the browser makes', async () => {
  // Nuxt compares this with what the browser makes, and that has no comments in it.
  const html = await renderOnServer('animated-lists')
  const list = html.match(/<ul class="remco-animated-lists.*?<\/ul>/s)[0]
  assert.doesNotMatch(list, /<!--|move-class|css=/)
})

test('with blur, items arrive and leave out of focus', async () => {
  const { page, close } = await openList({ settings: { blur: 12 } })
  try {
    const filters = await page.evaluate(async (list) => {
      document.querySelector(`${list} .done`).click()
      await new Promise(resolve => setTimeout(resolve))
      return [...document.querySelectorAll(`${list} > *`)].flatMap(item => item.getAnimations()).flatMap(animation => animation.effect.getKeyframes().map(({ filter }) => filter))
    }, LIST)
    assert.ok(filters.includes('blur(12px)'), String(filters))
    await rest(page)
    assert.equal(await page.locator(`${LIST} > *`).first().evaluate(item => getComputedStyle(item).filter), 'none')
  } finally { await close() }
})
