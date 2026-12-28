// What the text reveals have in common: when they play, and when they must not.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem } from '../../scripts/browser.mjs'

const ITEMS = {
  'line-reveal': { root: '.remco-line-reveal', hidden: '.is-hidden' },
  'letter-reveal': { root: '.remco-letter-reveal', hidden: '.is-hidden' },
  'word-reveal': { root: '.remco-word-reveal', hidden: '.is-split' },
}

for (const [name, { root, hidden }] of Object.entries(ITEMS)) {
  test(name, async (t) => {
    const { page, errors, close } = await openItem(name, { settings: { duration: 0.2, stagger: 0 } })
    const isShown = () => page.waitForFunction(([root, hidden]) => {
      const first = document.querySelector(root)
      return first && !first.querySelector(hidden)
    }, [root, hidden], { timeout: 3000 })
    const isHidden = () => page.evaluate(([root, hidden]) => Boolean(document.querySelector(root)?.querySelector(hidden)), [root, hidden])
    const remount = () => page.evaluate(async () => {
      window.remco.show(false)
      await new Promise(requestAnimationFrame)
      window.remco.show(true)
      await Promise.resolve()
    })
    const spaceAbove = height => page.evaluate((height) => {
      document.querySelector('main').previousElementSibling.style.height = height
    }, height)

    try {
      await t.test('waits when Nuxt scrolls to the top just after a new page mounts', async () => {
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
        await page.evaluate(async () => {
          window.remco.show(false)
          await new Promise(requestAnimationFrame)
          scrollTo(0, document.documentElement.scrollHeight)
          window.remco.show(true)
          // Later than the component's own setup, before the next frame.
          await new Promise(resolve => setTimeout(resolve))
          scrollTo(0, 0)
        })
        await page.waitForTimeout(700)
        assert.ok(await isHidden())
      })
      await t.test('plays when content above it shrinks, without scrolling', async () => {
        await spaceAbove('0')
        await isShown()
      })
      await t.test('plays at the top of a page without a scroll', async () => {
        await page.evaluate(() => { document.querySelector('main').nextElementSibling.style.height = '0' })
        await remount()
        await isShown()
        assert.equal(await page.evaluate(() => scrollY), 0)
      })
      await t.test('prints text that has not played yet', async () => {
        await spaceAbove('300vh')
        await remount()
        await page.waitForTimeout(300)
        assert.ok(await isHidden())
        await page.emulateMedia({ media: 'print' })
        const [opacity, height] = await page.evaluate(([root, hidden]) => {
          const text = document.querySelector(root).querySelector(hidden)
          return [getComputedStyle(text).opacity, document.querySelector(root).offsetHeight]
        }, [root, hidden])
        await page.emulateMedia({ media: 'screen' })
        assert.equal(opacity, '1')
        assert.ok(height > 10)
      })
      await t.test('keyboard focus shows hidden text', async () => {
        assert.ok(await isHidden())
        await page.evaluate(root => document.querySelector(root).dispatchEvent(new FocusEvent('focusin', { bubbles: true })), root)
        await isShown()
      })
      await t.test('unmounting while it waits stops watching', async () => {
        await page.evaluate(() => {
          window.watching = new Set()
          window.IntersectionObserver = class extends IntersectionObserver {
            observe(element) { window.watching.add(this); super.observe(element) }
            disconnect() { window.watching.delete(this); super.disconnect() }
          }
        })
        await remount()
        await page.waitForFunction(() => window.watching.size > 0)
        await page.evaluate(() => window.remco.show(false))
        await page.waitForFunction(() => window.watching.size === 0, undefined, { timeout: 1000 })
      })
      assert.deepEqual(errors, [])
    } finally {
      await close()
    }
  })
}

test('no text starts before it is well on the screen', async (t) => {
  for (const [name, { root, hidden }] of Object.entries({ ...ITEMS, 'stagger-reveal': { root: 'main', hidden: '[data-animating]' } })) {
    await t.test(name, async () => {
      const { page, errors, close } = await openItem(name, { settings: { duration: 0.2, stagger: 0 } })
      try {
        const own = name === 'stagger-reveal' ? '.remco-stagger-reveal' : root
        const topAt = part => page.evaluate(([own, part]) => {
          scrollTo(0, document.querySelector(own).getBoundingClientRect().top + scrollY - innerHeight * part)
        }, [own, part])
        const waits = () => page.evaluate(([own, hidden]) => {
          const first = document.querySelector(own)
          return first.matches(hidden) || Boolean(first.querySelector(hidden))
        }, [own, hidden])
        await topAt(0.75)
        await page.waitForTimeout(600)
        assert.ok(await waits(), 'still waits')
        await topAt(0.65)
        await page.waitForTimeout(900)
        assert.ok(!await waits(), 'has played')
        assert.deepEqual(errors, [])
      } finally {
        await close()
      }
    })
  }
})
