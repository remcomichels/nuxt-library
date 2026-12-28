import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const NAME = 'letter-reveal'
const TEXT = 'Quiet type, slowly coming into focus'
// Far enough for the last text of the demo to start too.
const scrollToDemo = page => page.evaluate(() => {
  const last = [...document.querySelectorAll('.remco-letter-reveal')].at(-1)
  scrollTo(0, last.getBoundingClientRect().top + scrollY - innerHeight * 0.6)
})
const settled = page => page.waitForFunction(() =>
  scrollY > 0 && [...document.querySelectorAll('.remco-letter-reveal')].every(el =>
    !el.querySelector('.copy').firstChild && getComputedStyle(el.querySelector('.text')).opacity === '1'))

async function withItem(options, run) {
  const item = await openItem(NAME, options)
  try {
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

test('the server HTML contains the text once, visible', async () => {
  const html = await renderOnServer(NAME)
  const text = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
  assert.equal(text.split(TEXT).length, 2)
  assert.doesNotMatch(html, /is-hidden|opacity/)
})

test('letters blur in one after another on scroll, then the plain text is back', async () => {
  await withItem({ settings: { duration: 0.6 } }, async (page) => {
    assert.equal(await page.locator('.statement .text').evaluate(el => getComputedStyle(el).opacity), '0')
    assert.equal(await page.locator('.letter').count(), 0, 'nothing is split before it is needed')
    await scrollToDemo(page)
    await page.waitForFunction(() => {
      const letters = [...document.querySelectorAll('.statement .letter')]
      return letters.some(el => +el.style.opacity > 0.3 && el.style.filter.includes('blur'))
        && letters.some(el => el.style.opacity === '0')
    })
    await settled(page)
    assert.equal(await page.locator('.letter').count(), 0)
  })
})

test('each letter sits exactly where it is in the real text, also after a resize', async () => {
  await withItem({ settings: { duration: 3 } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForSelector('.statement .letter')
    const largestShift = () => page.evaluate(() => {
      const root = document.querySelector('.statement')
      const boxes = (parent) => {
        const found = []
        const walker = document.createTreeWalker(parent, NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
          for (let i = 0; i < walker.currentNode.length; i++) {
            if (!walker.currentNode.data[i].trim()) continue
            const range = document.createRange()
            range.setStart(walker.currentNode, i)
            range.setEnd(walker.currentNode, i + 1)
            found.push(range.getBoundingClientRect())
          }
        }
        return found
      }
      const real = boxes(root.querySelector('.text'))
      const copy = boxes(root.querySelector('.copy'))
      if (real.length !== copy.length || !real.length) return Infinity
      return Math.max(...real.map((box, i) => Math.hypot(box.x - copy[i].x, box.y - copy[i].y)))
    })
    assert.ok(await largestShift() < 0.1, `shift ${await largestShift()}`)
    await page.setViewportSize({ width: 390, height: 900 })
    await page.waitForTimeout(100)
    assert.ok(await largestShift() < 0.1, `shift after resize ${await largestShift()}`)
  })
})

test('screen readers get the text once while it animates', async () => {
  await withItem({ settings: { duration: 3 } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForSelector('.statement .letter')
    const tree = await page.locator('main').ariaSnapshot()
    assert.equal(tree.split(TEXT).length, 2, tree)
  })
})

test('reduced motion shows the text without splitting, and reacts to a change', async () => {
  await withItem({ reducedMotion: true }, async (page) => {
    await scrollToDemo(page)
    await settled(page)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.waitForSelector('.letter')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await settled(page)
  })
})

test('settings replay the effect, and wait holds it back', async () => {
  await withItem({ settings: { duration: 0.2, stagger: 0, wait: true } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForTimeout(300)
    assert.equal(await page.locator('.letter').count(), 0)
    await page.evaluate(() => remco.set({ duration: 0.2, stagger: 0 }))
    await settled(page)
    await page.evaluate(() => remco.set({ duration: 2, blur: 20, tag: 'h3' }))
    await page.waitForSelector('h3.statement .letter')
  })
})

test('text at the very bottom of the page is still revealed', async () => {
  await withItem({ settings: { duration: 0.2, stagger: 0, start: 10 } }, async (page) => {
    await page.evaluate(() => {
      document.querySelector('main').nextElementSibling.remove()
      dispatchEvent(new Event('resize'))
      scrollTo(0, 1e6)
    })
    await settled(page)
  })
})

test('unmounting halfway leaves nothing running', async () => {
  await withItem({ settings: { duration: 5 } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForSelector('.letter')
    const letter = await page.$('.letter')
    await page.evaluate(() => remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-letter-reveal'))
    const before = await letter.evaluate(el => el.style.cssText)
    await page.evaluate(() => { scrollTo(0, 0); scrollTo(0, 900) })
    await page.waitForTimeout(200)
    assert.equal(await letter.evaluate(el => el.style.cssText), before)
    await page.evaluate(() => remco.show(true))
    await page.waitForSelector('.letter')
  })
})

test('the order decides which letter of a line comes first', async () => {
  for (const [order, check] of Object.entries({
    first: o => o[0] > o.at(-1),
    last: o => o.at(-1) > o[0],
    center: o => o[Math.floor(o.length / 2)] > o[0] && o[Math.floor(o.length / 2)] > o.at(-1),
    random: o => o.some((value, i) => i > 0 && value > o[i - 1] + 0.1) && o.some((value, i) => i > 0 && value < o[i - 1] - 0.1),
  })) {
    await withItem({ width: 1000, settings: { order, duration: 0.8, stagger: 0.12 } }, async (page) => {
      await scrollToDemo(page)
      await page.waitForFunction(() => [...document.querySelectorAll('.statement .letter')].some(el => +el.style.opacity > 0.8))
      const line = await page.$$eval('.statement .letter', (all) => {
        const top = all[0].getBoundingClientRect().top
        return all.filter(el => Math.abs(el.getBoundingClientRect().top - top) < 20).map(el => +el.style.opacity)
      })
      assert.ok(check(line), `${order}: ${line}`)
    })
  }
})
