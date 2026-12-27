import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const SLOW = { duration: 3, stagger: 0.3, ease: 'linear' }
const QUICK = { duration: 0.1, stagger: 0 }

async function withItem(options, run) {
  const item = await openItem('stagger-reveal', options)
  item.page.setDefaultTimeout(5000)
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
  const roots = () => [...document.querySelectorAll('.remco-stagger-reveal')]
  const children = () => roots().flatMap(root => [...root.children])
  const running = () => document.getAnimations().filter(animation => children().includes(animation.effect.target))
  window.sr = {
    children,
    running,
    list: () => [...roots().at(-1).children],
    delays: () => sr.list().map(child => child.getAnimations()[0].effect.getTiming().delay),
    opacities: () => children().map(child => Number(getComputedStyle(child).opacity)),
    waiting: () => children().length > 5 && running().length === children().length
      && running().every(animation => animation.playState === 'paused') && sr.opacities().every(value => value === 0),
    playing: () => sr.list().every(child => child.getAnimations()[0]?.playState === 'running'),
    done: () => children().length > 5 && document.getAnimations().length === 0 && sr.opacities().every(value => value === 1),
  }
}

const scrollToList = page => page.evaluate(() => sr.list()[0].parentElement.scrollIntoView({ block: 'center' }))
const waitFor = (page, state) => page.waitForFunction(name => sr[name](), state)

test('the server HTML has all content, visible', async () => {
  const html = await renderOnServer('stagger-reveal')
  assert.match(html, /<ol[^>]*remco-stagger-reveal/)
  assert.ok(html.match(/<li/g).length >= 5)
  assert.doesNotMatch(html, /opacity:\s*0|visibility|data-animating/)
})

test('children wait hidden, then come in one after the other and keep no styles', () => withItem({ settings: SLOW }, async (page) => {
  await waitFor(page, 'waiting')
  await scrollToList(page)
  await waitFor(page, 'playing')
  await page.waitForFunction(() => Number(getComputedStyle(sr.list()[1]).opacity) > 0.02)
  const [first, second, third] = await page.evaluate(() => sr.list().map(child => Number(getComputedStyle(child).opacity)))
  assert.ok(first > second && second >= third && third < 1, `${first}, ${second}, ${third}`)
  await page.evaluate(() => sr.running().forEach(animation => animation.finish()))
  await waitFor(page, 'done')
  assert.equal(await page.evaluate(() => sr.children().some(child => child.hasAttribute('style'))), false)
}))

test('the order decides who goes first, and random is the same every time', () => withItem({ settings: SLOW }, async (page) => {
  const delaysFor = async (settings) => {
    await page.evaluate(value => remco.set(value), { ...SLOW, ...settings })
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await waitFor(page, 'playing')
    return page.evaluate(() => sr.delays())
  }
  await scrollToList(page)
  await waitFor(page, 'playing')
  const first = await delaysFor({ order: 'first' })
  assert.deepEqual(first.map(Math.round), first.map((_, i) => i * 300))
  assert.deepEqual(await delaysFor({ order: 'last' }), first.toReversed())

  const center = await delaysFor({ order: 'center' })
  assert.deepEqual(center, center.toReversed(), 'the same on both sides')
  assert.equal(Math.min(...center), center[Math.floor(center.length / 2)])
  assert.equal(Math.max(...center), center[0])

  const random = await delaysFor({ order: 'random' })
  assert.notDeepEqual(random, first)
  assert.deepEqual(random.toSorted((a, b) => a - b), first)
  await delaysFor({ order: 'first' })
  assert.deepEqual(await delaysFor({ order: 'random' }), random)
}))

test('center spreads out in a circle over a grid', () => withItem({ settings: { ...SLOW, order: 'center' } }, async (page) => {
  await page.evaluate(() => {
    const list = sr.list()[0].parentElement
    while (list.children.length > 9) list.lastChild.remove()
    while (list.children.length < 9) list.append(document.createElement('li'))
    list.style.cssText = 'display:grid;grid-template:repeat(3,100px)/repeat(3,100px)'
    for (const child of list.children) child.style.cssText = 'height:100px;padding:0;margin:0;border:0;box-sizing:border-box;overflow:hidden'
    remco.set({ duration: 3, stagger: 0.3, order: 'center', distance: 10 })
  })
  await waitFor(page, 'waiting')
  await scrollToList(page)
  await waitFor(page, 'playing')
  assert.deepEqual((await page.evaluate(() => sr.delays())).map(Math.round), [600, 300, 600, 300, 0, 300, 600, 300, 600])
}))

test('every effect hides its children and ends in the same resting state', () => withItem({ settings: SLOW }, async (page) => {
  const looks = new Set()
  for (const effect of ['rise', 'blur', 'clip', 'scale']) {
    await page.evaluate(() => scrollTo(0, 0))
    await page.evaluate(value => remco.set({ duration: 0.1, stagger: 0, effect: value }), effect)
    await page.waitForFunction(() => sr.running().length === sr.children().length)
    looks.add(await page.evaluate(() => {
      const { opacity, translate, scale, filter, clipPath } = getComputedStyle(sr.list()[0])
      if (opacity !== '0' && !clipPath.includes('100%')) throw new Error('still visible')
      return [opacity, translate, scale, filter, clipPath].join()
    }))
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await waitFor(page, 'done')
  }
  assert.equal(looks.size, 4)
}))

test('a long list does not keep its last children waiting', () => withItem({ settings: { ...SLOW, stagger: 5 } }, async (page) => {
  await scrollToList(page)
  await waitFor(page, 'playing')
  assert.ok(Math.max(...await page.evaluate(() => sr.delays())) <= 2000)
}))

test('children added later are simply visible', () => withItem({ settings: SLOW }, async (page) => {
  const add = () => page.evaluate(() => {
    const child = document.createElement('li')
    child.className = 'late'
    sr.list()[0].before(child)
  })
  const late = () => page.evaluate(() => [...document.querySelectorAll('.late')]
    .map(child => [getComputedStyle(child).opacity, child.getAnimations().length]))
  await waitFor(page, 'waiting')
  await add()
  assert.deepEqual(await late(), [['1', 0]])
  await scrollToList(page)
  await page.waitForFunction(() => sr.list()[1].getAnimations()[0]?.playState === 'running')
  await add()
  assert.deepEqual(await late(), [['1', 0], ['1', 0]])
}))

test('focus inside hidden content shows it at once', () => withItem({ settings: SLOW }, async (page) => {
  await waitFor(page, 'waiting')
  await page.evaluate(() => document.querySelector('.remco-stagger-reveal a').focus({ preventScroll: true }))
  assert.equal(await page.evaluate(() => {
    const root = document.activeElement.closest('.remco-stagger-reveal')
    return [...root.children].every(child => getComputedStyle(child).opacity === '1')
  }), true)
}))

test('everything is there on paper', async () => {
  for (const effect of ['rise', 'clip']) {
    await withItem({ settings: { ...SLOW, effect } }, async (page) => {
      await page.waitForFunction(() => sr.children().length > 5 && sr.running().length === sr.children().length)
      await page.emulateMedia({ media: 'print' })
      assert.deepEqual(await page.evaluate(() => sr.children()
        .map(child => getComputedStyle(child))
        .filter(({ opacity, translate, clipPath }) => opacity !== '1' || translate !== 'none' || clipPath !== 'none').length), 0)
    })
  }
})

test('an unknown ease still plays, and another tag keeps working', () => withItem({ settings: { ...QUICK, ease: 'wobbly' } }, async (page) => {
  await scrollToList(page)
  await waitFor(page, 'done')
  await page.evaluate(() => remco.set({ duration: 3, tag: 'section' }))
  await waitFor(page, 'playing')
  assert.equal(await page.evaluate(() => sr.list()[0].parentElement.tagName), 'SECTION')
}))

test('reduced motion shows everything, also when it is switched on halfway', async () => {
  await withItem({ reducedMotion: true }, async (page) => {
    assert.equal(await page.evaluate(() => sr.done()), true)
    await scrollToList(page)
    await page.waitForTimeout(150)
    assert.equal(await page.evaluate(() => sr.done()), true)
  })
  await withItem({ settings: SLOW }, async (page) => {
    await scrollToList(page)
    await waitFor(page, 'playing')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await waitFor(page, 'done')
  })
})

test('unmounting leaves nothing running, while waiting and while playing', () => withItem({ settings: SLOW }, async (page) => {
  const unmount = () => page.evaluate(async () => {
    const animations = sr.running()
    remco.show(false)
    await new Promise(done => requestAnimationFrame(done))
    return [animations.length > 0, animations.every(animation => animation.playState === 'idle'), document.querySelector('main').children.length]
  })
  await waitFor(page, 'waiting')
  assert.deepEqual(await unmount(), [true, true, 0])
  await page.evaluate(() => remco.show(true))
  await waitFor(page, 'waiting')
  await scrollToList(page)
  await waitFor(page, 'playing')
  assert.deepEqual(await unmount(), [true, true, 0])
}))
