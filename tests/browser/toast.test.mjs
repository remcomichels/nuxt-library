import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const MODULE = join(import.meta.dirname, '../../library/toast/useToast.ts')
const quick = { timeout: 3000 }

/** Opens the demo, with useToast() on window.toast. Messages stay by default, so nothing depends on timing. */
async function openToast({ settings, ...options } = {}) {
  const item = await openItem('toast', { settings: { duration: 0, ...settings }, ...options })
  const { page } = item
  try {
    page.setDefaultTimeout(4000)
    await page.evaluate(async (path) => {
      // Without this, a phone shows the page 980px wide.
      document.head.insertAdjacentHTML('beforeend', '<meta name="viewport" content="width=device-width">')
      window.toast = (await import(path)).useToast()
      window.titles = () => [...document.querySelectorAll('.remco-toast__item:not([class*="leave"])')]
        .map(item => item.querySelector('.remco-toast__title').textContent.trim())
      window.item = title => [...document.querySelectorAll('.remco-toast__item')].find(item => item.textContent.includes(title))
      window.box = title => window.item(title).getBoundingClientRect().toJSON()
      /** The message that has the focus, or the id of another element. */
      window.focusIn = () => document.activeElement.closest('.remco-toast__item')?.querySelector('.remco-toast__title').textContent.trim()
        ?? document.activeElement.id
      document.querySelector('main').insertAdjacentHTML('beforebegin', '<input id="field">')
    }, `/@fs${MODULE}`)
    return { ...item, show: options => page.evaluate(options => window.toast.show(options), options) }
  } catch (error) {
    await item.close()
    throw error
  }
}

const titles = (page, expected) => page.waitForFunction(
  expected => JSON.stringify(window.titles()) === expected, JSON.stringify(expected), quick)

/** Waits until a message stands still, and returns its box. */
const settled = (page, title) => page.evaluate(title => new Promise((resolve, reject) => {
  const begin = performance.now()
  let previous = ''
  let still = 0
  const timer = setInterval(() => {
    const box = window.item(title) && window.box(title)
    if (!box || performance.now() - begin > 3000) {
      clearInterval(timer)
      return reject(new Error(`${title} ${box ? 'keeps moving' : 'is not there'}`))
    }
    const now = JSON.stringify(box)
    still = now === previous ? still + 1 : 0
    previous = now
    if (still < 3) return
    clearInterval(timer)
    resolve(box)
  }, 30)
}), title)

test('the server sends empty live regions, and never keeps messages', async () => {
  const html = await renderOnServer('toast')
  assert.match(html, /role="status"/)
  assert.match(html, /role="alert"/)
  assert.match(html, /<button/)
  assert.doesNotMatch(html, /remco-toast__item/)

  // Node has no window either, so this is what happens during server rendering.
  const { useToast } = await import(MODULE)
  useToast().show('Meant for one visitor')
  assert.equal(useToast().toasts.value.length, 0)
})

test('messages are read aloud, pile up, fan out on hover and close with the mouse', async () => {
  const { page, errors, close, show } = await openToast()
  try {
    assert.equal(await page.locator('[role=status]').textContent(), '')
    await page.focus('#field')
    await show({ title: 'First', text: 'With some text' })
    await page.waitForFunction(() => /First.*With some text/.test(document.querySelector('[role=status]').textContent), null, quick)
    await show({ title: 'Broken', type: 'error' })
    await page.waitForFunction(() => document.querySelector('[role=alert]').textContent.includes('Broken'), null, quick)
    assert.doesNotMatch(await page.locator('[role=status]').textContent(), /Broken/)
    await show('Third')
    await show('Fourth')
    await titles(page, ['Fourth', 'Third', 'Broken'])

    const front = await settled(page, 'Fourth')
    const behind = await settled(page, 'Third')
    assert.ok(front.right <= 1440 && front.right > 1380 && front.bottom <= 900 && front.bottom > 840, JSON.stringify(front))
    assert.ok(behind.top < front.top && behind.bottom > front.top, 'piled up')
    assert.ok(behind.width < front.width, 'smaller at the back')

    await page.mouse.move(front.x + 60, front.y + front.height / 2)
    await page.waitForFunction(() => window.box('Third').bottom < window.box('Fourth').top, null, quick)
    // The space between two messages also counts as hovering.
    const above = await settled(page, 'Third')
    await page.mouse.move(front.x + 60, (above.bottom + front.top) / 2)
    assert.ok((await settled(page, 'Third')).bottom < front.top)

    await page.locator('.remco-toast__item', { hasText: 'Third' }).locator('.remco-toast__close').click()
    await titles(page, ['Fourth', 'Broken', 'First'])
    assert.equal(await page.evaluate(() => window.focusIn()), 'field', 'the mouse never takes the focus')
    await page.mouse.move(200, 200)
    await page.waitForFunction(() => window.box('Broken').bottom > window.box('Fourth').top, null, quick)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('a message leaves by itself, but not on hover, with focus or in a hidden tab', async () => {
  const { page, close, show } = await openToast()
  try {
    const stays = async (title) => {
      await page.waitForTimeout(500)
      assert.ok((await page.evaluate(() => window.titles())).includes(title), `${title} stays`)
    }
    await show({ title: 'Short', duration: 0.3 })
    await titles(page, ['Short'])
    await titles(page, [])

    await show({ id: 'hovered', title: 'Hovered' })
    await titles(page, ['Hovered'])
    const box = await settled(page, 'Hovered')
    await page.mouse.move(box.x + 40, box.y + 20)
    await show({ id: 'hovered', title: 'Hovered', duration: 0.3 })
    await stays('Hovered')
    await page.mouse.move(200, 200)
    await titles(page, [])

    await show({ title: 'Focused', duration: 0.3 })
    await page.keyboard.press('F8')
    await stays('Focused')
    await page.keyboard.press('F8')
    await titles(page, [])

    const setTab = state => page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
    await setTab('hidden')
    await show({ title: 'Hidden', duration: 0.3 })
    await stays('Hidden')
    await setTab('visible')
    await titles(page, [])
  } finally { await close() }
})

test('keyboard: reach, use and close messages, and get the focus back', async () => {
  const { page, close, show } = await openToast()
  const focus = () => page.evaluate(() => window.focusIn())
  try {
    await page.focus('#field')
    for (const title of ['One', 'Two']) await show(title)
    await page.evaluate(() => window.toast.show({ title: 'Three', action: { label: 'Undo', onClick: () => { window.undone = true } } }))
    await titles(page, ['Three', 'Two', 'One'])
    assert.equal(await focus(), 'field', 'a new message does not take the focus')

    await page.keyboard.press('F8')
    assert.equal(await focus(), 'Three')
    await page.waitForFunction(() => window.box('Two').bottom < window.box('Three').top, null, quick)
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Undo')
    await page.keyboard.press('Enter')
    await titles(page, ['Two', 'One'])
    assert.equal(await page.evaluate(() => window.undone), true)
    assert.equal(await focus(), 'Two')

    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Close')
    await page.keyboard.press('Enter')
    await titles(page, ['One'])
    assert.equal(await focus(), 'One')
    await page.keyboard.press('Escape')
    await titles(page, [])
    assert.equal(await focus(), 'field')

    // The site can close a message too, also while it has the focus.
    await show({ id: 'busy', title: 'Busy' })
    await titles(page, ['Busy'])
    await page.keyboard.press('F8')
    await page.evaluate(() => window.toast.dismiss('busy'))
    await titles(page, [])
    assert.equal(await focus(), 'field')
  } finally { await close() }
})

test('swiping: a long one closes, a short one springs back', async () => {
  const { page, close, show } = await openToast({ touch: true, width: 390, height: 844 })
  const client = await page.context().newCDPSession(page)
  const swipe = async (title, dx, dy) => {
    const box = await settled(page, title)
    const [x, y] = [box.x + 80, box.y + 20]
    const touch = (type, points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points })
    await touch('touchStart', [{ x, y }])
    for (let i = 1; i <= 5; i++) {
      await page.waitForTimeout(20)
      await touch('touchMove', [{ x: x + dx * i / 5, y: y + dy * i / 5 }])
    }
    await page.waitForTimeout(100)
    await touch('touchEnd', [])
  }
  try {
    for (const title of ['One', 'Two', 'Three']) await show(title)
    const before = await settled(page, 'Three')
    assert.ok(before.x >= 0 && before.right <= 390, `fits on a phone: ${JSON.stringify(before)}`)
    await swipe('Three', 30, 0)
    assert.equal((await settled(page, 'Three')).x, before.x)
    await swipe('Three', 0, -120)
    assert.equal((await settled(page, 'Three')).y, before.y, 'not away from the edge')
    await swipe('Three', 160, 0)
    await titles(page, ['Two', 'One'])
    await swipe('Two', 0, 90)
    await titles(page, ['One'])
    await swipe('One', -160, 0)
    await titles(page, [])
  } finally { await close() }
})

test('a message can be updated, and stays while it is loading', async () => {
  const { page, close, show } = await openToast({ settings: { duration: 0.3 } })
  try {
    await show({ id: 'film', title: 'Uploading', type: 'loading' })
    await page.waitForTimeout(500)
    await titles(page, ['Uploading'])
    await page.evaluate(() => { window.before = window.item('Uploading') })
    await show({ id: 'film', title: 'Uploaded', type: 'success' })
    await titles(page, ['Uploaded'])
    assert.ok(await page.evaluate(() => window.before === window.item('Uploaded')), 'the same element')
    await titles(page, [])
  } finally { await close() }
})

test('works above a modal dialog, also when the dialog is removed', async () => {
  const { page, errors, close, show } = await openToast()
  /** Is the close button of this message on top, and does it react? */
  const onTop = title => page.waitForFunction((title) => {
    const button = window.item(title)?.querySelector('.remco-toast__close')
    if (!button) return false
    const { x, y, width, height } = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  }, title, quick)
  const openDialog = () => page.evaluate(() => {
    const dialog = document.createElement('dialog')
    dialog.id = 'dialog'
    dialog.style.cssText = 'width:100vw;height:100vh;max-width:none;max-height:none;box-sizing:border-box'
    dialog.innerHTML = '<button id="inside">Save</button>'
    document.body.append(dialog)
    dialog.showModal()
  })
  try {
    await show('Before')
    await openDialog()
    await onTop('Before')
    assert.equal(await page.evaluate(() => window.focusIn()), 'inside')
    assert.ok(await page.evaluate(() => Boolean(document.querySelector('[role=alert]').closest('dialog'))), 'live regions are not inert')
    await show('During')
    await onTop('During')
    await page.keyboard.press('F8')
    assert.equal(await page.evaluate(() => window.focusIn()), 'During')
    await page.keyboard.press('Escape')
    await titles(page, ['Before'])
    assert.ok(await page.evaluate(() => document.querySelector('#dialog').open), 'Escape only closed the message')

    await page.evaluate(() => document.querySelector('#dialog').remove())
    await onTop('Before')
    await openDialog()
    await onTop('Before')
    await page.evaluate(() => document.querySelector('#dialog').close())
    await page.waitForFunction(() => !document.querySelector('.remco-toast__list').closest('dialog'), null, quick)
    await onTop('Before')

    // A popover that opens later may not cover the messages either.
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div id="menu" popover style="inset:0;width:100vw;height:100vh">Menu</div>')
      document.querySelector('#menu').showPopover()
    })
    await onTop('Before')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('settings respond while messages are showing', async () => {
  const { page, close, show } = await openToast({ settings: { position: 'top-left', visible: 2, gap: 30 } })
  const set = settings => page.evaluate(settings => window.remco.set({ duration: 0, ...settings }), settings)
  try {
    for (const title of ['One', 'Two', 'Three']) await show(title)
    await titles(page, ['Three', 'Two'])
    const corner = await settled(page, 'Three')
    assert.ok(corner.x < 60 && corner.y < 60, JSON.stringify(corner))
    await page.keyboard.press('F8')
    const gap = async () => (await settled(page, 'Two')).top - (await settled(page, 'Three')).bottom
    assert.ok(Math.abs(await gap() - 30) < 1)

    await set({ position: 'bottom-center', visible: 3, gap: 8, closeButton: false })
    await titles(page, ['Three', 'Two', 'One'])
    const centre = await settled(page, 'Three')
    assert.ok(Math.abs(centre.x + centre.width / 2 - 720) < 2 && centre.bottom > 840, JSON.stringify(centre))
    assert.ok(Math.abs(centre.top - (await settled(page, 'Two')).bottom - 8) < 1)
    const button = page.locator('.remco-toast__close').first()
    assert.equal(await button.evaluate(el => getComputedStyle(el).opacity), '0')
    await page.keyboard.press('Tab')
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.remco-toast__close')).opacity === '1', null, quick)

    await page.keyboard.press('F8')
    await set({ duration: 0.3 })
    await titles(page, [])
  } finally { await close() }
})

test('reduced motion: messages fade in place', async () => {
  const { page, close, show } = await openToast({ reducedMotion: true })
  try {
    await show('Calm')
    await page.locator('.remco-toast__item').waitFor()
    const moving = await page.evaluate(() => document.getAnimations()
      .map(animation => animation.transitionProperty ?? animation.animationName).filter(name => name !== 'opacity'))
    assert.deepEqual(moving, [])
    const { bottom } = await page.evaluate(() => window.box('Calm'))
    assert.ok(bottom <= 900 && bottom > 840)
    await page.evaluate(() => window.toast.dismiss())
    await page.waitForFunction(() => !document.querySelector('.remco-toast__item'), null, quick)
  } finally { await close() }
})

test('unmounting gives the focus back and leaves nothing behind', async () => {
  const { page, errors, close, show } = await openToast()
  try {
    await page.evaluate(() => {
      window.remco.show(false)
      window.listeners = new Set()
      for (const target of [document, window]) {
        const { addEventListener, removeEventListener } = target
        target.addEventListener = (type, ...rest) => { window.listeners.add(type); addEventListener.call(target, type, ...rest) }
        target.removeEventListener = (type, ...rest) => { window.listeners.delete(type); removeEventListener.call(target, type, ...rest) }
      }
    })
    await page.waitForFunction(() => !document.querySelector('.remco-toast'))
    await page.evaluate(() => window.remco.show(true))
    await page.waitForFunction(() => window.listeners.size > 0, null, quick)
    await page.focus('#field')
    await show({ title: 'Going', duration: 5 })
    await titles(page, ['Going'])
    await page.keyboard.press('F8')
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('[class*="remco-toast"]'), null, quick)
    assert.equal(await page.evaluate(() => window.focusIn()), 'field')
    assert.deepEqual(await page.evaluate(() => [...window.listeners]), [])
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('expand keeps the messages fanned out, and they still close by themselves', async () => {
  const { page, show, close } = await openToast({ settings: { expand: true, duration: 1.2 } })
  try {
    await show('One')
    await show('Two')
    await settled(page, 'One')
    const [one, two] = await page.evaluate(() => [window.box('One'), window.box('Two')])
    assert.ok(one.bottom <= two.top - 11, `${one.bottom} above ${two.top}`)
    await titles(page, [])
  } finally { await close() }
})

test('every look has text you can read, and a pill is as wide as its text', async () => {
  const { page, show, close } = await openToast()
  try {
    await show({ title: 'Saved', type: 'success' })
    const width = async (look) => {
      await page.evaluate(value => window.remco.set({ duration: 0, look: value }), look)
      await page.waitForTimeout(700)
      return page.evaluate(() => ({ width: window.box('Saved').width, ink: getComputedStyle(window.item('Saved')).color, paper: getComputedStyle(window.item('Saved')).backgroundColor }))
    }
    assert.equal((await width('card')).width, 380)
    assert.ok((await width('pill')).width < 200)
    const colour = await width('color')
    assert.equal(colour.ink, 'rgb(255, 255, 255)')
    assert.match(colour.paper, /0\.10\d* 0\.47\d* 0\.29\d*|28, 122, 76/)
  } finally { await close() }
})
