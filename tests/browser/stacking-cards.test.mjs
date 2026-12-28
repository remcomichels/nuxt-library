import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const ROOT = '.remco-stacking-cards'
// Most tests use fixed places on the screen, so they pile up at the top, and all cards stay visible.
const DEFAULTS = { position: 'top', top: 80, offset: 16, gap: 24, visible: 10 }

let item
let page

before(async () => {
  item = await openItem('stacking-cards', { settings: DEFAULTS })
  page = item.page
})
after(() => item?.close())

beforeEach(async () => {
  await page.evaluate((settings) => {
    scrollTo(0, 0)
    remco.show(true)
    remco.set(settings)
  }, DEFAULTS)
  await page.waitForFunction(root => document.querySelector(root)?.children[0].style.position === 'sticky', ROOT)
})

/** Scrolls until the last card has reached its place in the pile. */
async function scrollToPile(target = page) {
  await target.evaluate((root) => {
    const element = document.querySelector(root)
    const last = element.lastElementChild
    scrollBy(0, element.getBoundingClientRect().bottom - last.offsetHeight - parseFloat(last.style.top || 0))
  }, ROOT)
}

const cards = (target = page) => target.evaluate(root => [...document.querySelector(root).children].map((card) => {
  const { top, bottom, width } = card.getBoundingClientRect()
  return { top, bottom, width, filter: getComputedStyle(card).filter }
}), ROOT)

const firstIsShrunk = root => document.querySelector(root).children[0].getBoundingClientRect().width
  < document.querySelector(root).lastElementChild.getBoundingClientRect().width * 0.95

test('the server sends every card', async () => {
  const html = await renderOnServer('stacking-cards')
  assert.equal(html.match(/<article/g)?.length, 6)
  assert.doesNotMatch(html, /sticky/)
})

test('cards pile up, each a little lower, with covered cards smaller and darker', async () => {
  await scrollToPile()
  await page.waitForFunction(firstIsShrunk, ROOT)
  const pile = await cards()
  pile.forEach((card, index) => assert.ok(Math.abs(card.top - (80 + index * 16)) < 1.5, `card ${index} is at ${card.top}`))
  for (let i = 1; i < pile.length; i++) assert.ok(pile[i - 1].width < pile[i].width)
  assert.match(pile[0].filter, /brightness\(0\.\d+\)/)
  assert.equal(pile.at(-1).filter, 'none')
})

test('only the last cards stay visible, and the pile stays in its place', async () => {
  await page.evaluate(settings => remco.set({ ...settings, visible: 3 }), DEFAULTS)
  await page.waitForFunction(root => document.querySelector(root).children[5].style.top === '112px', ROOT, { timeout: 5000 })
  /** Scrolls until this card has just reached the pile, or a part of the way. */
  const land = async (index, part = 1) => {
    await page.evaluate(([root, index, part]) => {
      const { children } = document.querySelector(root)
      const stick = i => parseFloat(children[i].style.top)
      // Place in the list, without what sticking adds to it.
      const flow = [...children].slice(0, index).reduce((sum, card) => sum + card.offsetHeight + 24, 0)
      const start = stick(index - 1) + children[index - 1].offsetHeight
      const wanted = start + (stick(index) - start) * part
      scrollBy(0, document.querySelector(root).getBoundingClientRect().top + flow - wanted)
    }, [ROOT, index, part])
    await page.waitForTimeout(80)
    return page.evaluate(root => [...document.querySelector(root).children].map(card => ({ top: card.getBoundingClientRect().top, opacity: Number(getComputedStyle(card).opacity) })), ROOT)
  }
  const three = await land(2)
  assert.deepEqual(three.map(({ opacity }) => opacity), [1, 1, 1, 1, 1, 1])
  const halfway = await land(3, 0.5)
  assert.ok(Math.abs(halfway[0].opacity - 0.5) < 0.05, `${halfway[0].opacity} halfway`)
  for (const index of [3, 4, 5]) {
    const pile = await land(index)
    pile.slice(0, index + 1).forEach(({ top, opacity }, i) => {
      const depth = index - i
      assert.equal(Math.round(opacity * 100) / 100, depth < 3 ? 1 : 0, `card ${i} under ${depth} cards`)
      if (depth < 3) assert.ok(Math.abs(top - (112 - depth * 16)) < 1.5, `card ${i} is at ${top}`)
    })
  }
})

test('without settings the pile forms at the top of the screen', async () => {
  await page.evaluate(() => remco.set({}))
  // Only three cards stay visible, so the fourth stops at the place of the third.
  await page.waitForFunction(root => document.querySelector(root).children[3].style.top === '112px', ROOT, { timeout: 5000 })
  await scrollToPile()
  await page.waitForFunction(firstIsShrunk, ROOT)
  const pile = await cards()
  pile.slice(-3).forEach(({ top }, index) => assert.ok(Math.abs(top - 80 - index * 16) < 1.5, `card ${index} is at ${top}`))
})

test('with center the pile forms in the middle of the screen', async () => {
  await page.evaluate(() => remco.set({ position: 'center' }))
  // Three visible cards of 460px, each 16px lower: 492px on a screen of 900px.
  await page.waitForFunction(root => document.querySelector(root).children[0].style.top === '204px', ROOT, { timeout: 5000 })
  await scrollToPile()
  await page.waitForFunction(firstIsShrunk, ROOT)
  const pile = await cards()
  const above = pile.at(-3).top
  const below = 900 - pile.at(-1).bottom
  assert.ok(Math.abs(above - below) < 2, `${above}px above and ${below}px below the pile`)
})

test('a centred pile follows the screen height and never goes above top', async () => {
  await page.evaluate(() => remco.set({ position: 'center', top: 80, visible: 4 }))
  try {
    await page.setViewportSize({ width: 1440, height: 1200 })
    await page.waitForFunction(root => document.querySelector(root).children[0].style.top === '346px', ROOT, { timeout: 5000 })
    await page.setViewportSize({ width: 1440, height: 440 })
    await page.waitForFunction(root => document.querySelector(root).children[0].style.top === '80px', ROOT)
  }
  finally {
    await page.setViewportSize({ width: 1440, height: 900 })
  }
})

test('a list high on the page is not pushed down to the middle', async () => {
  const spacer = height => page.evaluate((value) => { document.querySelector('main').previousElementSibling.style.height = value }, height)
  await page.evaluate(() => remco.set({ position: 'center' }))
  try {
    // The content above can also change later, so without touching the cards.
    await spacer('120px')
    await page.waitForFunction(root => document.querySelector(root).children[0].style.top === '120px', ROOT, { timeout: 5000 })
    const [first, second] = await cards()
    assert.equal(first.top, 120)
    assert.equal(second.top - first.bottom, 24)
  }
  finally {
    await spacer('120vh')
  }
  await page.waitForFunction(root => document.querySelector(root).children[0].style.top === '204px', ROOT, { timeout: 5000 })
})

test('the finished pile leaves the screen as one', async () => {
  await scrollToPile()
  await page.waitForFunction(firstIsShrunk, ROOT)
  const before = await cards()
  await page.evaluate(() => scrollBy(0, 150))
  const after = await cards()
  after.forEach((card, index) => assert.ok(Math.abs(before[index].top - card.top - 150) < 1.5, `card ${index}`))
})

test('settings respond while the page is open', async () => {
  await scrollToPile()
  await page.evaluate(() => remco.set({ position: 'top', top: 40, offset: 30, scale: 1, dim: 0 }))
  await page.waitForFunction(root => document.querySelector(root).children[1].style.top === '70px', ROOT)
  await page.waitForFunction(root => getComputedStyle(document.querySelector(root).children[0]).filter === 'none', ROOT)
  const [first, second] = await cards()
  assert.equal(first.width, second.width)
})

test('a card taller than the screen can be read to its end before it sticks', async () => {
  await page.evaluate((root) => { document.querySelector(root).children[1].style.height = '1500px' }, ROOT)
  await page.waitForFunction(root => document.querySelector(root).children[1].style.top === `${innerHeight - 1500}px`, ROOT)
  // Scroll to where the next card is about to come in.
  await page.evaluate((root) => {
    scrollBy(0, document.querySelector(root).children[2].getBoundingClientRect().top - innerHeight)
  }, ROOT)
  const pile = await cards()
  assert.ok(pile[1].bottom <= 901 && pile[1].bottom > 850, `bottom is at ${pile[1].bottom}`)
})

test('cards added and removed later join the pile', async () => {
  await page.evaluate((root) => {
    const extra = document.createElement('article')
    extra.style.height = '300px'
    document.querySelector(root).append(extra)
  }, ROOT)
  await page.waitForFunction(root => document.querySelector(root).children[6].style.top === '176px', ROOT)
  await page.evaluate(root => document.querySelector(root).children[6].remove(), ROOT)
  await page.waitForFunction(root => document.querySelector(root).lastElementChild.style.marginBottom === '', ROOT)
})

test('keyboard focus brings a covered card back into view', async () => {
  await scrollToPile()
  await page.waitForFunction(firstIsShrunk, ROOT)
  await page.evaluate((root) => {
    const link = Object.assign(document.createElement('a'), { href: '#', id: 'covered', textContent: 'Link' })
    link.style.cssText = 'position:absolute;bottom:40px;left:40px'
    document.querySelector(root).children[0].append(link)
    link.focus({ focusVisible: true })
  }, ROOT)
  await page.waitForFunction(() => {
    const link = document.querySelector('#covered')
    const { left, top } = link.getBoundingClientRect()
    return document.elementFromPoint(left + 4, top + 4) === link
  })
  await page.evaluate(() => document.querySelector('#covered').remove())
})

test('nothing keeps running off-screen or after unmounting', async () => {
  const frames = () => page.evaluate(() => new Promise((resolve) => {
    const original = window.requestAnimationFrame
    let count = 0
    window.requestAnimationFrame = (callback) => { count++; return original(callback) }
    setTimeout(() => { window.requestAnimationFrame = original; resolve(count) }, 200)
  }))
  await scrollToPile()
  await page.waitForFunction(firstIsShrunk, ROOT)
  assert.ok(await frames() > 0)
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(100)
  assert.equal(await frames(), 0)
  await scrollToPile()
  await page.waitForFunction(firstIsShrunk, ROOT)
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(50)
  assert.equal(await frames(), 0)
  assert.deepEqual(item.errors, [])
})

test('reduced motion shows a normal list, and follows a changed preference', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(root => document.querySelector(root).children[0].style.position === '', ROOT)
  await scrollToPile()
  await page.waitForTimeout(100)
  const list = await cards()
  for (let i = 1; i < list.length; i++) assert.ok(list[i].top >= list[i - 1].bottom)
  assert.ok(list.every(card => card.filter === 'none' && card.width === list[0].width))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction(root => document.querySelector(root).children[0].style.position === 'sticky', ROOT)
  assert.deepEqual(item.errors, [])
})
