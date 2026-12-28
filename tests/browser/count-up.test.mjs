import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const NUMBER = '.remco-count-up'
const DEMO = join(import.meta.dirname, '../../library/count-up/demo.vue')

// The last child is what a visitor sees; the first is the real text underneath.
const shown = page => page.evaluate(s => document.querySelector(s).lastElementChild.textContent, NUMBER)
const waitForShown = (page, text) => page.waitForFunction(
  ([s, t]) => document.querySelector(s).lastElementChild.textContent === t, [NUMBER, text], { timeout: 5000 })
const scrollToNumber = page => page.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), NUMBER)

/** What is on screen and how wide it is, every frame until the count is over. */
const record = page => page.evaluate(s => new Promise((resolve) => {
  const element = document.querySelector(s)
  const frames = []
  element.scrollIntoView({ block: 'center' })
  requestAnimationFrame(function step() {
    frames.push({
      number: Number(element.lastElementChild.textContent.replace(/[^\d.-]/g, '')),
      width: element.getBoundingClientRect().width,
      readable: [...element.children].filter(child => !child.ariaHidden).map(child => child.textContent).join('|'),
    })
    if (element.children.length > 1) requestAnimationFrame(step)
    else resolve(frames)
  })
}), NUMBER)

async function withItem(options, run) {
  const item = await openItem('count-up', options)
  try {
    await run(item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

test('the server sends the final number, and it hydrates cleanly', async () => {
  const html = await renderOnServer('count-up')
  assert.match(html, />48,260</)
  assert.doesNotMatch(html, /aria-hidden="true"[^>]*>0</)
  await withItem({}, async ({ page }) => {
    const text = await page.evaluate(async ([html, demo]) => {
      window.remco.show(false)
      const vueUrl = (await (await fetch('/main.js')).text()).match(/from\s*"([^"]*\/vue\.[^"]*)"/)[1]
      const { createSSRApp } = await import(vueUrl)
      const { default: Demo } = await import(`/@fs${demo}`)
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.append(container)
      createSSRApp(Demo).mount(container)
      return container.querySelector('.remco-count-up').firstElementChild.textContent
    }, [html, DEMO])
    assert.equal(text, '48,260')
  })
})

test('waits off-screen, then counts up at a steady width, read out once', async () => {
  await withItem({ settings: { value: 1280, duration: 0.6, prefix: '$', suffix: '+' } }, async ({ page }) => {
    assert.equal(await shown(page), '$0+')
    const frames = await record(page)
    const numbers = frames.map(frame => frame.number)
    assert.ok(new Set(numbers).size > 10, `only ${new Set(numbers).size} steps`)
    assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b))
    assert.equal(numbers.at(-1), 1280)
    assert.equal(new Set(frames.map(frame => frame.width)).size, 1)
    assert.deepEqual([...new Set(frames.map(frame => frame.readable))], ['$1,280+'])
  })
})

test('a new value counts on from the current number', async () => {
  await withItem({ settings: { value: 1000, duration: 0.3 } }, async ({ page }) => {
    await scrollToNumber(page)
    await waitForShown(page, '1,000')
    await page.evaluate(() => window.remco.set({ value: 500, duration: 0.3 }))
    await page.evaluate(() => new Promise(requestAnimationFrame))
    const numbers = (await record(page)).map(frame => frame.number)
    assert.ok(numbers.every(number => number >= 500 && number <= 1000), String(numbers))
    assert.ok(numbers.some(number => number > 500 && number < 1000))
    assert.equal(numbers.at(-1), 500)
  })
})

test('formats decimals and locale live, and survives a half-typed locale', async () => {
  await withItem({ settings: { value: 1234.5, duration: 0 } }, async ({ page }) => {
    await scrollToNumber(page)
    const set = settings => page.evaluate(s => window.remco.set({ value: 1234.5, duration: 0, ...s }), settings)
    await set({ decimals: 2, locale: 'nl-NL' })
    await waitForShown(page, '1.234,50')
    await set({ decimals: 1, locale: 'n' })
    await waitForShown(page, '1,234.5')
  })
})

test('pauses when scrolled away and goes on when it returns', async () => {
  await withItem({ settings: { value: 100000, duration: 1.5, ease: 'none' } }, async ({ page }) => {
    await scrollToNumber(page)
    await page.waitForFunction(s => document.querySelector(s).lastElementChild.textContent.length > 5, NUMBER)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(150)
    const paused = await shown(page)
    await page.waitForTimeout(200)
    assert.equal(await shown(page), paused)
    assert.notEqual(paused, '100,000')
    await scrollToNumber(page)
    await waitForShown(page, '100,000')
  })
})

test('reduced motion shows the final number straight away, also mid-count', async () => {
  await withItem({ reducedMotion: true, settings: { value: 1280 } }, async ({ page }) => {
    assert.equal(await shown(page), '1,280')
    await page.evaluate(() => window.remco.set({ value: 900 }))
    await waitForShown(page, '900')
  })
  await withItem({ settings: { value: 1280, duration: 60 } }, async ({ page }) => {
    await scrollToNumber(page)
    await page.waitForFunction(s => document.querySelector(s).lastElementChild.textContent !== '0', NUMBER)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await waitForShown(page, '1,280')
  })
})

test('unmounting mid-count leaves no frame callbacks or observers', async () => {
  await withItem({ settings: { value: 1280, duration: 60 } }, async ({ page }) => {
    await page.evaluate(() => {
      window.frames_ = 0
      window.watching = new Set()
      const request = window.requestAnimationFrame
      window.requestAnimationFrame = callback => (window.frames_++, request(callback))
      const { observe, disconnect } = IntersectionObserver.prototype
      IntersectionObserver.prototype.observe = function (element) { window.watching.add(this); observe.call(this, element) }
      IntersectionObserver.prototype.disconnect = function () { window.watching.delete(this); disconnect.call(this) }
      // Mount again, so every observer is counted.
      window.remco.show(false)
    })
    await page.waitForFunction(() => !document.querySelector('.remco-count-up'))
    await page.evaluate(() => window.remco.show(true))
    await page.waitForFunction(() => window.watching.size > 0)
    await scrollToNumber(page)
    await page.waitForFunction(() => window.frames_ > 5)
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-count-up'))
    // page.waitForFunction itself uses frames, so compare over a plain timeout.
    const before = await page.evaluate(() => window.frames_)
    await page.waitForTimeout(200)
    assert.ok(await page.evaluate(() => window.frames_) - before <= 1)
    assert.equal(await page.evaluate(() => window.watching.size), 0)
  })
})

/** Per rolling digit: which one you see most of, and how far its column is from the real digit. */
const columns = page => page.evaluate((s) => {
  const root = document.querySelector(s)
  const text = root.querySelector('.final').firstChild
  const real = [...text.data].flatMap((char, i) => {
    if (!/\d/.test(char)) return []
    const range = document.createRange()
    range.setStart(text, i)
    range.setEnd(text, i + 1)
    return [range.getBoundingClientRect()]
  })
  return [...root.querySelectorAll('.digit')].map((digit, i) => {
    const box = digit.getBoundingClientRect()
    const middle = box.top + box.height / 2
    const away = part => Math.abs(part.getBoundingClientRect().top + part.getBoundingClientRect().height / 2 - middle)
    const [nearest] = [...digit.querySelectorAll('.part')].sort((a, b) => away(a) - away(b))
    const range = document.createRange()
    range.selectNodeContents(digit.querySelector('.room'))
    const own = range.getBoundingClientRect()
    return { digit: nearest.textContent, off: Math.max(Math.abs(own.left - real[i].left), Math.abs(own.top - real[i].top)) }
  })
}, NUMBER)

test('rolling digits stand exactly on the real ones and end on the final number', () =>
  withItem({ settings: { effect: 'roll', duration: 1.2 } }, async ({ page }) => {
    await scrollToNumber(page)
    await page.waitForSelector(`${NUMBER} .digit`)
    await page.waitForTimeout(300)
    const rolling = await columns(page)
    assert.equal(rolling.length, 5)
    assert.ok(rolling.every(({ off }) => off < 1.5), JSON.stringify(rolling))
    // Watch every frame, and keep the last one before the plain number returns.
    const last = await page.evaluate(s => new Promise((resolve) => {
      const root = document.querySelector(s)
      let seen
      requestAnimationFrame(function step() {
        const digits = [...root.querySelectorAll('.digit')]
        if (digits.length === 0) return resolve(seen)
        seen = digits.map((digit) => {
          const middle = digit.getBoundingClientRect().top + digit.getBoundingClientRect().height / 2
          const away = part => Math.abs(part.getBoundingClientRect().top + part.getBoundingClientRect().height / 2 - middle)
          return [...digit.querySelectorAll('.part')].sort((a, b) => away(a) - away(b))[0].textContent
        }).join('')
        requestAnimationFrame(step)
      })
    }), NUMBER)
    assert.equal(last, '48260')
    assert.equal(await page.$eval(NUMBER, el => el.textContent.trim()), '48,260')
  }))

test('a prefix with digits does not roll, and a digit that stays the same stands still', () =>
  withItem({ settings: { effect: 'roll', prefix: '24/7 ', from: 1200, value: 1250, duration: 4, ease: 'none' } }, async ({ page }) => {
    await scrollToNumber(page)
    await page.waitForSelector(`${NUMBER} .digit`)
    await page.waitForTimeout(400)
    const still = await page.$$eval(`${NUMBER} .digit`, all => all.map(digit => /translateY\(0(%|px)?\)/.test(digit.querySelector('.part').style.transform)))
    assert.deepEqual(still.slice(0, 2), [true, true])
    assert.equal(still.length, 4)
    assert.match(await page.$eval(`${NUMBER} .roll`, el => el.textContent), /^24\/7 /)
  }))

test('it waits with counting until the number reaches the start line', () =>
  withItem({ settings: { duration: 0.4 } }, async ({ page }) => {
    const topAt = part => page.evaluate(([s, part]) => {
      scrollTo(0, document.querySelector(s).getBoundingClientRect().top + scrollY - innerHeight * part)
    }, [NUMBER, part])
    await topAt(0.76)
    await page.waitForTimeout(600)
    assert.equal(await shown(page), '0')
    await topAt(0.66)
    await waitForShown(page, '48,260')
  }))
