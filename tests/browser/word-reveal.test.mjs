import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const FIRST = '.remco-word-reveal'
const COPY = '.remco-word-reveal__copy'

async function withItem(options, run) {
  const item = await openItem('word-reveal', options)
  try {
    await run(item.page, item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

// Puts the top of the first text at a fraction of the window height.
const scrollToText = (page, at = 0.5) => page.evaluate(([selector, at]) => {
  scrollBy(0, document.querySelector(selector).getBoundingClientRect().top - innerHeight * at)
}, [FIRST, at])

const revealed = page => page.waitForFunction(selector => !document.querySelector(selector).querySelector('.remco-word-reveal__copy'), FIRST)

const wordStyles = page => page.$eval(`${FIRST} ${COPY}`, copy => [...copy.querySelectorAll('.remco-word-reveal__word')].map((word) => {
  const style = getComputedStyle(word)
  return { opacity: Number(style.opacity), transform: style.transform }
}))

// The line each word is on, measured without changing the text.
const lines = page => page.$eval(`${FIRST} .remco-word-reveal__text`, (text) => {
  const tops = new Set()
  const range = document.createRange()
  range.selectNodeContents(text)
  for (const rect of range.getClientRects()) tops.add(Math.round(rect.bottom / 10))
  return tops.size
})

test('the server HTML has the whole text, unsplit and visible', async () => {
  const html = await renderOnServer('word-reveal')
  assert.match(html, /Good work takes its time/)
  assert.doesNotMatch(html, /__copy|is-split|opacity/)
})

test('words wait below the fold, then appear one after another', () => withItem({ settings: { duration: 0.5, stagger: 0.2 } }, async (page) => {
  await page.waitForSelector(COPY, { state: 'attached' })
  assert.ok((await wordStyles(page)).every(word => word.opacity === 0 && word.transform !== 'none'))

  await scrollToText(page)
  await page.waitForFunction(selector => Number(getComputedStyle(document.querySelector(selector)).opacity) > 0.5, `${FIRST} .remco-word-reveal__word`)
  const words = await wordStyles(page)
  assert.ok(words[0].opacity > words.at(-1).opacity)
  await revealed(page)
  assert.equal(await page.$eval(`${FIRST} .remco-word-reveal__text`, text => getComputedStyle(text).opacity), '1')
}))

test('after the reveal the text wraps normally when the window resizes', () => withItem({ settings: { duration: 0.1, stagger: 0.01 } }, async (page) => {
  await scrollToText(page)
  await revealed(page)
  const wide = await lines(page)
  await page.setViewportSize({ width: 320, height: 900 })
  assert.ok(await lines(page) > wide, 'more lines in a narrow window')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  await page.setViewportSize({ width: 1440, height: 900 })
  assert.equal(await lines(page), wide)
}))

test('screen readers get the text exactly once while it is split', () => withItem({}, async (page) => {
  await page.waitForSelector(COPY, { state: 'attached' })
  const client = await page.context().newCDPSession(page)
  const { nodes } = await client.send('Accessibility.getFullAXTree')
  const text = nodes.filter(node => !node.ignored && node.role?.value === 'StaticText').map(node => node.name.value).join(' ')
  assert.equal(text.split('Good work').length - 1, 1)
}))

test('changing a setting plays the reveal again', () => withItem({ settings: { duration: 0.1, stagger: 0.01 } }, async (page) => {
  await scrollToText(page)
  await revealed(page)
  await page.evaluate(() => window.remco.set({ tag: 'h1', duration: 5, stagger: 0.01, offset: 80 }))
  await page.waitForSelector(`h1${FIRST} ${COPY}`, { state: 'attached' })
  assert.ok((await wordStyles(page)).at(-1).opacity < 1)
}))

test('reduced motion shows the text without splitting, also when switched on later', async () => {
  await withItem({ reducedMotion: true }, async (page) => {
    await scrollToText(page)
    assert.equal(await page.locator(COPY).count(), 0)
    assert.equal(await page.$eval(`${FIRST} .remco-word-reveal__text`, text => getComputedStyle(text).opacity), '1')
  })
  await withItem({}, async (page) => {
    await page.waitForSelector(COPY, { state: 'attached' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(selector => !document.querySelector(selector), COPY)
  })
})

test('unmounting halfway leaves nothing running', () => withItem({}, async (page) => {
  await scrollToText(page)
  await page.waitForFunction(selector => Number(getComputedStyle(document.querySelector(selector)).opacity) > 0, `${FIRST} .remco-word-reveal__word`)
  // The same module files the component uses, so the same GSAP instance.
  const running = () => page.evaluate(async () => {
    const urls = performance.getEntriesByType('resource').map(entry => entry.name)
    const { default: gsap } = await import(urls.find(url => /\/gsap\.js/.test(url)))
    const { ScrollTrigger } = await import(urls.find(url => /\/gsap_ScrollTrigger\.js/.test(url)))
    // ScrollTrigger keeps a paused refresh timer of its own; that one has no elements.
    const tweens = gsap.globalTimeline.getChildren(true, true, false).filter(tween => tween.targets().some(target => target instanceof Element))
    return { tweens: tweens.length, triggers: ScrollTrigger.getAll().length }
  })
  const before = await running()
  assert.ok(before.tweens > 0 && before.triggers > 0)
  await page.evaluate(() => window.remco.show(false))
  await page.waitForFunction(selector => !document.querySelector(selector), FIRST)
  assert.deepEqual(await running(), { tweens: 0, triggers: 0 })
}))
