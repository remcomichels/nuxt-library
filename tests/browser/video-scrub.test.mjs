import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// The demo records its own clip in the browser, which takes about two seconds,
// so the scrolling tests share one page. They run in order; the last unmounts.
let item
let page

const TRACK = '.remco-video-scrub'

/** Scroll until `progress` (0–1) of the video's scroll distance has passed. */
const scrollToProgress = (target, progress) => target.evaluate(([selector, value]) => {
  const track = document.querySelector(selector)
  const stage = track.firstElementChild
  const stickyTop = parseFloat(getComputedStyle(stage).top) || 0
  const start = track.getBoundingClientRect().top + scrollY - stickyTop
  scrollTo(0, start + value * (track.offsetHeight - stage.offsetHeight))
}, [TRACK, progress])

/** Wait until the video has settled at `progress` of its duration. */
const waitForProgress = (target, progress) => target.waitForFunction((value) => {
  const video = document.querySelector('video')
  return Number.isFinite(video.duration) && !video.seeking && video.paused
    && Math.abs(video.currentTime / video.duration - value) < 0.03
}, progress, { timeout: 8000 })

before(async () => {
  item = await openItem('video-scrub')
  page = item.page
  await page.waitForFunction(() => document.querySelector('video').src.startsWith('blob:'))
})
after(() => item?.close())

test('the server HTML has the video, ready for iOS, and the content on top', async () => {
  const html = await renderOnServer('video-scrub')
  const video = html.match(/<video[^>]*>/)[0]
  for (const attribute of ['muted', 'playsinline', 'preload']) assert.match(video, new RegExp(`\\b${attribute}`))
  assert.match(html, /First contact/)
})

test('scrolling down and up moves the video, which stays in view', async () => {
  for (const progress of [0, 0.5, 1, 0.25]) {
    await scrollToProgress(page, progress)
    await waitForProgress(page, progress)
    const box = await page.locator('video').boundingBox()
    assert.ok(box.y >= 0 && box.y + box.height <= 901, `video is out of view at ${progress}: ${JSON.stringify(box)}`)
  }
  assert.deepEqual(item.errors, [])
})

test('a new seek never starts while the previous one is running', async () => {
  const result = await page.evaluate(async (selector) => {
    const video = document.querySelector('video')
    const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
    let seeks = 0
    let overlapping = 0
    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => native.get.call(video),
      set: (value) => {
        seeks++
        if (video.seeking) overlapping++
        native.set.call(video, value)
      },
    })
    const top = document.querySelector(selector).getBoundingClientRect().top + scrollY
    for (let frame = 0; frame < 60; frame++) {
      scrollTo(0, top + frame * 25)
      await new Promise(requestAnimationFrame)
    }
    delete video.currentTime
    return { seeks, overlapping }
  }, TRACK)
  assert.ok(result.seeks > 5, `only ${result.seeks} seeks`)
  assert.equal(result.overlapping, 0)
})

test('length and smoothing respond while the page is open', async () => {
  const scrollDistance = () => page.evaluate((selector) => {
    const track = document.querySelector(selector)
    return (track.offsetHeight - track.firstElementChild.offsetHeight) / innerHeight
  }, TRACK)
  await page.evaluate(() => window.remco.set({ length: 4, smoothing: 2 }))
  assert.ok(Math.abs(await scrollDistance() - 4) < 0.01)

  await scrollToProgress(page, 0)
  await waitForProgress(page, 0)
  await scrollToProgress(page, 1)
  await page.waitForTimeout(150)
  const lagging = await page.evaluate(() => document.querySelector('video').currentTime / document.querySelector('video').duration)
  assert.ok(lagging < 0.6, `with smoothing the video is already at ${lagging}`)

  await page.evaluate(() => window.remco.set({ length: 1, smoothing: 0 }))
  assert.ok(Math.abs(await scrollDistance() - 1) < 0.01)
  await scrollToProgress(page, 0.5)
  await waitForProgress(page, 0.5)
})

test('backward, back and forth, and in steps', async () => {
  const cases = [
    [{ direction: 'backward' }, [[0, 1], [0.25, 0.75], [1, 0]]],
    [{ direction: 'back-and-forth' }, [[0.25, 0.5], [0.5, 1], [1, 0]]],
    [{ steps: 4 }, [[0.3, 0.25], [0.45, 0.5]]],
  ]
  for (const [settings, places] of cases) {
    await page.evaluate(settings => window.remco.set({ length: 1, smoothing: 0, ...settings }), settings)
    for (const [scrolled, place] of places) {
      await scrollToProgress(page, scrolled)
      await waitForProgress(page, place)
    }
  }
})

test('with grow the video starts small and ends at its full size, in step with the scroll', async () => {
  await page.evaluate(() => window.remco.set({ length: 1, smoothing: 0, grow: 50 }))
  /** Width of the video, compared with its full width, when the top of the track is this far down the screen. */
  const sizeAt = async (part) => {
    await page.evaluate(([selector, part]) => scrollBy(0, document.querySelector(selector).getBoundingClientRect().top - innerHeight * part), [TRACK, part])
    await page.waitForTimeout(120)
    return page.evaluate(selector => document.querySelector(`${selector} > *`).getBoundingClientRect().width / document.querySelector(selector).offsetWidth, TRACK)
  }
  const [entering, halfway, pinned] = [await sizeAt(0.98), await sizeAt(0.4), await sizeAt(-0.4)]
  assert.ok(entering < 0.53 && halfway > entering + 0.1 && pinned === 1, `${entering} ${halfway} ${pinned}`)
  await scrollToProgress(page, 0.5)
  await waitForProgress(page, 0.5)
  await page.evaluate(() => window.remco.set({}))
})

test('off-screen nothing runs, and after unmounting nothing is left', async () => {
  const framesRequested = () => page.evaluate(async () => {
    const native = window.requestAnimationFrame
    let count = 0
    window.requestAnimationFrame = (callback) => { count++; return native(callback) }
    await new Promise(resolve => setTimeout(resolve, 250))
    window.requestAnimationFrame = native
    return count
  })
  await page.evaluate(() => window.remco.set({ length: 4 }))
  await scrollToProgress(page, 0.5)
  await page.waitForTimeout(100)
  assert.ok(await framesRequested() > 0, 'expected frames while in view')

  // The test page is too short to get a full screen away from the demo.
  await page.evaluate((selector) => { document.querySelector(selector).style.marginTop = '300vh'; scrollTo(0, 0) }, TRACK)
  await page.waitForTimeout(150)
  assert.equal(await framesRequested(), 0, 'frames requested while off-screen')

  await scrollToProgress(page, 0.5)
  await page.waitForTimeout(100)
  const video = await page.evaluateHandle(() => document.querySelector('video'))
  await page.evaluate(() => window.remco.show(false))
  await page.waitForTimeout(100)
  assert.equal(await framesRequested(), 0, 'frames requested after unmounting')
  assert.deepEqual(await video.evaluate(element => [element.paused, element.hasAttribute('src')]), [true, false])
  assert.deepEqual(item.errors, [])
})

test('reduced motion shows a normal block that does not move, and reacts to a change', async () => {
  const reduced = await openItem('video-scrub', { reducedMotion: true })
  try {
    await reduced.page.waitForFunction(() => document.querySelector('video').src.startsWith('blob:'))
    const state = () => reduced.page.evaluate((selector) => {
      const track = document.querySelector(selector)
      const video = document.querySelector('video')
      return { extra: track.offsetHeight - track.firstElementChild.offsetHeight, time: video.currentTime, paused: video.paused, height: video.offsetHeight, poster: video.poster !== '' }
    }, TRACK)
    await reduced.page.evaluate(() => scrollTo(0, innerHeight * 1.2))
    await reduced.page.waitForTimeout(200)
    const { height, ...rest } = await state()
    assert.deepEqual(rest, { extra: 0, time: 0, paused: true, poster: true })
    assert.ok(height > 100)

    await reduced.page.emulateMedia({ reducedMotion: 'no-preference' })
    await scrollToProgress(reduced.page, 0.5)
    await waitForProgress(reduced.page, 0.5)

    await reduced.page.emulateMedia({ reducedMotion: 'reduce' })
    await reduced.page.waitForFunction(() => document.querySelector('video').currentTime === 0)
    assert.equal((await state()).extra, 0)
    assert.deepEqual(reduced.errors, [])
  } finally {
    await reduced.close()
  }
})
