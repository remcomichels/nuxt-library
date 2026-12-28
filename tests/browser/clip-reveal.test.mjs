import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const CLIP = '.remco-clip-reveal__clip'

/** Opens the demo, always closes it, and fails on any page error. */
async function withItem(options, run) {
  const item = await openItem('clip-reveal', options)
  try {
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

const clipPaths = page => page.$$eval(CLIP, all => all.map(el => getComputedStyle(el).clipPath))
const scrollToDemo = page => page.evaluate(() => document.querySelector('main').scrollIntoView())
const allOpen = page => page.waitForFunction(clip =>
  [...document.querySelectorAll(clip)].every(el => getComputedStyle(el).clipPath === 'none'), CLIP)

test('the server HTML shows the content unclipped', async () => {
  const html = await renderOnServer('clip-reveal')
  assert.match(html, /<svg/)
  assert.doesNotMatch(html, /clip-path/)
})

test('content is covered below the fold, wipes open on scroll and ends without leftovers', () =>
  withItem({ settings: { direction: 'right', duration: 0.6 } }, async (page) => {
    assert.ok((await clipPaths(page)).every(path => /^inset\(0\S* 100% /.test(path)))

    await scrollToDemo(page)
    await page.waitForFunction((clip) => {
      const right = Number(getComputedStyle(document.querySelector(clip)).clipPath.match(/^inset\(0\S* ([\d.]+)%/)?.[1])
      return right > 5 && right < 95
    }, CLIP)
    // The zoomed content must not make the page wider.
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)

    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await allOpen(page)
    await page.waitForFunction(() => document.getAnimations().length === 0)
  }))

test('it waits until the top edge reaches the start line', () =>
  withItem({ settings: { start: 50 } }, async (page) => {
    const topAt = part => page.evaluate((part) => {
      const top = document.querySelector('.remco-clip-reveal').getBoundingClientRect().top + scrollY
      scrollTo(0, top - innerHeight * part)
    }, part)
    await topAt(0.6)
    await page.waitForTimeout(250)
    assert.notEqual((await clipPaths(page))[0], 'none')
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    await topAt(0.45)
    await page.waitForFunction(clip => document.querySelector(clip).getAnimations().length === 1, CLIP)
  }))

test('content at the end of the page opens, even when it cannot reach the start line', () =>
  withItem({ settings: { start: 10, duration: 0.1 } }, async (page) => {
    await page.evaluate(() => { document.querySelector('main').nextElementSibling.style.height = '0' })
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await page.waitForFunction((clip) => {
      const last = [...document.querySelectorAll(clip)].at(-1)
      return last.getBoundingClientRect().top > innerHeight * 0.1 && getComputedStyle(last).clipPath === 'none'
    }, CLIP)
  }))

test('changing a setting plays the reveal again with the new value', () =>
  withItem({ settings: { duration: 0.1 } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForFunction(clip => getComputedStyle(document.querySelector(clip)).clipPath === 'none', CLIP)
    await page.evaluate(() => window.remco.set({ direction: 'left', duration: 3, delay: 0.5, ease: 'not an ease' }))
    await page.waitForFunction(clip => document.querySelector(clip).getAnimations().length === 1, CLIP)
    const { path, timing } = await page.$eval(CLIP, el => ({
      path: el.getAnimations()[0].effect.getKeyframes()[0].clipPath,
      timing: el.getAnimations()[0].effect.getTiming(),
    }))
    assert.match(path, /^inset\(0\S* 0\S* 0\S* 100%\)$/)
    assert.equal(timing.duration, 3000)
    assert.equal(timing.delay, 500)
  }))

test('play() shows the reveal again, for every instance', () =>
  withItem({ settings: { duration: 0.1 } }, async (page) => {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await allOpen(page)
    await page.evaluate(() => window.remco.set({ duration: 3 }))
    await page.waitForFunction(() => document.getAnimations().length === 6)
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.finish()))
    await allOpen(page)
    await page.evaluate(() => document.querySelector('main button').click())
    await page.waitForFunction(() => document.getAnimations().length === 6, null, { timeout: 3000 })
  }))

test('reduced motion shows everything at once, also when it is switched on later', async () => {
  await withItem({ reducedMotion: true }, async (page) => {
    const paths = await clipPaths(page)
    assert.ok(paths.length > 0 && paths.every(path => path === 'none'))
    await scrollToDemo(page)
    await page.waitForTimeout(150)
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
  })
  await withItem({}, async (page) => {
    assert.ok((await clipPaths(page)).every(path => path !== 'none'))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await allOpen(page)
  })
})

test('unmounting halfway leaves nothing running', () =>
  withItem({ settings: { duration: 3 } }, async (page) => {
    await scrollToDemo(page)
    await page.waitForFunction((clip) => {
      window.running = document.querySelector(clip).getAnimations()[0]
      return window.running
    }, CLIP)
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-clip-reveal') && window.running.playState === 'idle')
    await page.evaluate(() => scrollTo(0, 0))
  }))

/** How much of the first picture shows at this part of the movement, from 0 to 1, measured in a grid of points. */
const shown = (page, part) => page.evaluate(async ([clip, part]) => {
  const element = document.querySelector(clip)
  for (const animation of document.getAnimations()) {
    animation.pause()
    animation.currentTime = animation.effect.getComputedTiming().endTime * part
  }
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  const { left, top, width, height } = element.getBoundingClientRect()
  const points = Array.from({ length: 400 }, (_, i) => [(i % 20 + 0.5) / 20, (Math.floor(i / 20) + 0.5) / 20])
  const hit = points.map(([x, y]) => element.contains(document.elementFromPoint(left + x * width, top + y * height)))
  const at = (x, y) => hit[Math.floor(y * 20) * 20 + Math.floor(x * 20)]
  return { share: hit.filter(Boolean).length / 400, middle: at(0.5, 0.5), left: at(0, 0.5), right: at(0.99, 0.5), top: at(0.5, 0), corner: at(0, 0) }
}, [CLIP, part])

test('every shape starts closed, ends completely open and leaves nothing behind', () =>
  withItem({ width: 700, height: 900, settings: { duration: 2, delay: 0, ease: 'linear' } }, async (page) => {
    await scrollToDemo(page)
    for (const shape of ['side', 'circle', 'curtain', 'window', 'slant', 'blinds']) {
      for (const direction of ['up', 'down', 'left', 'right']) {
        await page.evaluate(next => window.remco.set({ duration: 2, delay: 0, ease: 'linear', ...next }), { shape, direction })
        await page.waitForFunction(clip => document.querySelector(clip).getAnimations().length === 1, CLIP)
        const name = `${shape} ${direction}`
        assert.equal((await shown(page, 0)).share, 0, `${name} starts closed`)
        const half = (await shown(page, 0.5)).share
        assert.ok(half > 0.15 && half < 0.85, `${name} is halfway: ${half}`)
        assert.equal((await shown(page, 0.999)).share, 1, `${name} ends open`)
      }
    }
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.finish()))
    await allOpen(page)
  }))

test('each shape opens in its own way', () =>
  withItem({ width: 700, height: 900, settings: { duration: 2, delay: 0, ease: 'linear' } }, async (page) => {
    await scrollToDemo(page)
    const half = async (settings) => {
      await page.evaluate(next => window.remco.set({ duration: 2, delay: 0, ease: 'linear', ...next }), settings)
      await page.waitForTimeout(80)
      return shown(page, 0.45)
    }
    const circle = await half({ shape: 'circle' })
    assert.deepEqual([circle.middle, circle.left, circle.corner], [true, false, false])
    // Sideways or up and down, both halves at once.
    const curtain = await half({ shape: 'curtain', direction: 'right' })
    assert.deepEqual([curtain.middle, curtain.top, curtain.left, curtain.right], [true, true, false, false])
    const upright = await half({ shape: 'curtain', direction: 'up' })
    assert.deepEqual([upright.middle, upright.top, upright.left, upright.right], [true, false, true, true])
    const window = await half({ shape: 'window' })
    assert.deepEqual([window.middle, window.top, window.left], [true, false, false])
    const slant = await half({ shape: 'slant', direction: 'right' })
    assert.deepEqual([slant.left, slant.right], [true, false])
    // Some of every slat, so it shows on both sides.
    const blinds = await half({ shape: 'blinds', direction: 'right' })
    assert.ok(blinds.left && blinds.share > 0.3 && blinds.share < 0.7)
  }))
