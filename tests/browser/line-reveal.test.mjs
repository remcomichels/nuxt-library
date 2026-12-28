import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const SLOW = { duration: 3, stagger: 0.3, ease: 'none' }

async function withItem(options, run) {
  const item = await openItem('line-reveal', options)
  try {
    await item.page.evaluate(addHelpers)
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

// Runs in the page.
function addHelpers() {
  const roots = () => [...document.querySelectorAll('.remco-line-reveal')]
  const squash = value => value.replace(/\s+/g, ' ').trim()
  window.lr = {
    roots,
    texts: () => roots().map(root => root.querySelector('.remco-line-reveal__text')),
    masks: root => [...root.querySelectorAll('.remco-line-reveal__mask')],
    waiting: () => window.lr.texts().every(text => getComputedStyle(text).opacity === '0'),
    playing: () => roots().every(root => window.lr.masks(root).length > 0),
    done: () => window.lr.texts().every(text => getComputedStyle(text).opacity === '1')
      && !document.querySelector('.remco-line-reveal__line'),
    // The lines as the browser itself wraps the real text.
    browserLines(root) {
      const walker = document.createTreeWalker(root.querySelector('.remco-line-reveal__text'), NodeFilter.SHOW_TEXT)
      const found = []
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let i = 0; i < node.length; i++) {
          const range = document.createRange()
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const rect = range.getClientRects()[0]
          const last = found.at(-1)
          if (last && (!rect || !rect.width || rect.top < last.bottom - rect.height / 2)) last.text += node.data[i]
          else if (rect?.width) found.push({ text: node.data[i], bottom: rect.bottom, top: rect.top })
        }
      }
      return found.map(line => squash(line.text))
    },
    splitLines: root => window.lr.masks(root).map(mask => squash(mask.textContent)),
  }
}

// Far enough for the last text of the demo to start too.
const scrollToText = page => page.evaluate(() => {
  const last = [...document.querySelectorAll('.remco-line-reveal')].at(-1)
  scrollTo(0, last.getBoundingClientRect().top + scrollY - innerHeight * 0.6)
})
const waitFor = (page, state) => page.waitForFunction(name => window.lr[name](), state)

async function assertSameLines(page) {
  const all = await page.evaluate(() => lr.roots().map(root => [lr.splitLines(root), lr.browserLines(root)]))
  for (const [split, browser] of all) assert.deepEqual(split, browser)
  return all.map(([split]) => split.length)
}

test('the server HTML has the text, visible', async () => {
  const html = await renderOnServer('line-reveal')
  assert.match(html, /Every good story begins <em[^>]*>slowly,<\/em> line by line/)
  assert.doesNotMatch(html, /is-hidden|opacity/)
})

test('waits off-screen, then slides the lines up one after the other', () => withItem({ settings: SLOW }, async (page) => {
  assert.equal(await page.evaluate(() => lr.waiting() && !lr.playing()), true)
  await scrollToText(page)
  await waitFor(page, 'playing')
  await page.waitForTimeout(600)
  const offsets = await page.evaluate(() => [...lr.roots()[0].querySelectorAll('.remco-line-reveal__line')]
    .map(line => new DOMMatrix(getComputedStyle(line).transform).f / line.offsetHeight))
  assert.ok(offsets.length > 1)
  assert.ok(offsets[0] > 0 && offsets[0] < 1, `first line is moving: ${offsets}`)
  assert.ok(offsets[0] < offsets[1], `second line is behind: ${offsets}`)
  await assertSameLines(page)
  await page.evaluate(() => remco.set({ duration: 0.2, stagger: 0 }))
  await waitFor(page, 'done')
}))

test('masks leave room for descenders and lines sit exactly on the real text', () => withItem({ settings: SLOW }, async (page) => {
  await scrollToText(page)
  await waitFor(page, 'playing')
  const { room, shift } = await page.evaluate(() => {
    const root = lr.roots()[0]
    const masks = lr.masks(root)
    const size = parseFloat(getComputedStyle(root).fontSize)
    const lineHeight = parseFloat(getComputedStyle(root).lineHeight)
    const text = root.querySelector('.remco-line-reveal__text').getBoundingClientRect()
    return {
      room: Math.min(...masks.map(mask => (mask.getBoundingClientRect().height - lineHeight) / 2 / size)),
      shift: Math.max(...masks.map((mask, i) => {
        const box = mask.getBoundingClientRect()
        return Math.abs((box.top + box.bottom) / 2 - (text.top + lineHeight * (i + 0.5)))
      })),
    }
  })
  assert.ok(room > 0.2, `room below each line: ${room}em`)
  assert.ok(shift < 1, `lines are ${shift}px away from the text`)
}))

test('lines match the browser at every width, with balanced text and an <em>', () => withItem({ settings: SLOW }, async (page) => {
  await scrollToText(page)
  await waitFor(page, 'playing')
  for (const width of [1000, 620, 480, 350]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await assertSameLines(page)
  }
}))

test('a resize before, during and after the reveal gives correct lines', () => withItem({ settings: SLOW }, async (page) => {
  await page.setViewportSize({ width: 700, height: 900 })
  // Narrower means longer, so scroll further to reach the second text.
  await scrollToText(page)
  await waitFor(page, 'playing')
  const [before, secondBefore] = await assertSameLines(page)

  await page.setViewportSize({ width: 390, height: 900 })
  await page.waitForFunction(count => lr.splitLines(lr.roots()[1]).length > count, secondBefore)
  await assertSameLines(page)
  assert.ok(before > 1)

  await page.evaluate(() => remco.set({ duration: 0.2, stagger: 0 }))
  await waitFor(page, 'done')
  const narrow = await page.evaluate(() => lr.browserLines(lr.roots()[1]).length)
  await page.setViewportSize({ width: 1440, height: 900 })
  const wide = await page.evaluate(() => lr.browserLines(lr.roots()[1]).length)
  assert.ok(wide < narrow, `${narrow} lines became ${wide}`)
  assert.equal(await page.evaluate(() => lr.done()), true)
}))

test('changing a setting plays it again, also with another tag', () => withItem({ settings: { duration: 0.2, stagger: 0 } }, async (page) => {
  await scrollToText(page)
  await waitFor(page, 'done')
  await page.evaluate(() => remco.set({ duration: 3, tag: 'h3' }))
  await waitFor(page, 'playing')
  assert.deepEqual(await page.evaluate(() => lr.roots().map(root => root.tagName)), ['H3', 'H3'])
}))

test('reduced motion shows the text at once, also when it is switched on later', async () => {
  await withItem({ reducedMotion: true }, async (page) => {
    assert.equal(await page.evaluate(() => lr.done()), true)
    await scrollToText(page)
    await page.waitForTimeout(200)
    assert.equal(await page.evaluate(() => lr.done()), true)
  })
  await withItem({ settings: SLOW }, async (page) => {
    await scrollToText(page)
    await waitFor(page, 'playing')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await waitFor(page, 'done')
  })
})

test('unmounting halfway leaves nothing running', () => withItem({ settings: SLOW }, async (page) => {
  // The same module instances the component uses.
  const count = () => page.evaluate(async () => {
    const urls = performance.getEntriesByType('resource').map(entry => entry.name)
    const load = part => import(urls.find(url => url.includes(part)))
    const { gsap } = await load('/gsap.js')
    return gsap.globalTimeline.getChildren(true, true, false).filter(tween => tween.vars.yPercent !== undefined).length
  })
  await scrollToText(page)
  await waitFor(page, 'playing')
  assert.equal(await count(), 2)
  await page.evaluate(() => remco.show(false))
  assert.equal(await count(), 0)
  assert.equal(await page.evaluate(() => document.querySelector('main').children.length), 0)
}))

test('from every direction, and tilted, a line starts completely behind its mask and ends in place', () =>
  withItem({ width: 600, settings: { duration: 0.3, stagger: 0 } }, async (page) => {
    await scrollToText(page)
    await waitFor(page, 'done')
    const FROM = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }
    for (const [direction, side] of Object.entries(FROM)) {
      for (const rotate of [0, 8, -8]) {
        const name = `${direction} ${rotate}`
        await page.evaluate(next => window.remco.set(next), { duration: 0.6, stagger: 0.5, ease: 'none', direction, rotate })
        await waitFor(page, 'playing')
        // The last line still waits. Where is it, and how much of it shows inside its mask?
        const { shown, at, tilted } = await page.evaluate(() => {
          const mask = lr.masks(lr.roots()[0]).at(-1)
          const [outer, inner] = [mask.getBoundingClientRect(), mask.firstChild.getBoundingClientRect()]
          const across = Math.min(outer.right, inner.right) - Math.max(outer.left, inner.left)
          const down = Math.min(outer.bottom, inner.bottom) - Math.max(outer.top, inner.top)
          const away = (a, b) => Math.abs(a - b) < 5 ? 0 : Math.sign(a - b)
          return {
            shown: Math.min(across, down),
            at: [away(inner.left + inner.right, outer.left + outer.right), away(inner.top + inner.bottom, outer.top + outer.bottom)],
            tilted: Math.abs(new DOMMatrix(getComputedStyle(mask.firstChild).transform).b) > 0.1,
          }
        })
        assert.ok(shown < 1, `${name}: ${shown}px shows`)
        const upright = direction === 'up' || direction === 'down'
        assert.equal(at[upright ? 1 : 0], side[upright ? 1 : 0], `${name} comes from the right side`)
        assert.equal(tilted, upright && rotate !== 0, `${name} is tilted`)
      }
    }
    await waitFor(page, 'done')
  }))
