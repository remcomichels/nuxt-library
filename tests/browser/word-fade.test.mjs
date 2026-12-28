import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const TEXT = '.remco-word-fade'
const opacities = page => page.$$eval(`${TEXT} .remco-word-fade__word`, words => words.map(word => Number(getComputedStyle(word).opacity)))

/** Scroll until the text's top (0), bottom (1) or anything between is on the 70% line. */
const scrollToProgress = (page, progress) => page.evaluate(([selector, progress]) => {
  const { top, height } = document.querySelector(selector).getBoundingClientRect()
  scrollTo(0, scrollY + top + height * progress - innerHeight * 0.7)
}, [TEXT, progress])

const waitForOpacity = (page, which, value) => page.waitForFunction(([selector, which, value]) => {
  const words = [...document.querySelectorAll(`${selector} .remco-word-fade__word`)]
  return words.length > 0 && Math.abs(Number(getComputedStyle(words.at(which)).opacity) - value) < 0.02
}, [TEXT, which, value], { timeout: 4000 })

async function withItem(options, run) {
  // The demo has its own start and end; these tests are about the defaults.
  const item = await openItem('word-fade', { ...options, settings: { start: 70, end: 70, ...options.settings } })
  try {
    await run(item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

test('the text is whole and visible in the server HTML', async () => {
  const html = await renderOnServer('word-fade')
  assert.match(html, /<p class="remco-word-fade[ "]/)
  assert.doesNotMatch(html, /remco-word-fade__word|opacity/)
})

test('words light up in order while scrolling, and dim again on the way back', () => withItem({}, async ({ page }) => {
  await scrollToProgress(page, 0)
  await waitForOpacity(page, 0, 0.2)
  await scrollToProgress(page, 0.5)
  await waitForOpacity(page, 0, 1)
  const middle = await opacities(page)
  assert.equal(middle.at(-1), 0.2)
  assert.deepEqual(middle, middle.toSorted((a, b) => b - a))
  await scrollToProgress(page, 1.05)
  await waitForOpacity(page, -1, 1)
  await scrollToProgress(page, -0.1)
  await waitForOpacity(page, 0, 0.2)
}))

test('splitting changes neither the text, its size, nor what a screen reader gets', () => withItem({ width: 390 }, async ({ page }) => {
  const read = () => page.$eval(TEXT, el => ({
    text: el.textContent.trim(),
    height: el.offsetHeight,
    hidden: el.querySelectorAll('[aria-hidden]').length + Number(el.hasAttribute('aria-label')),
    split: el.querySelectorAll('.remco-word-fade__word').length > 0,
  }))
  const split = await read()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(selector => !document.querySelector(`${selector}__word`), TEXT)
  const whole = await read()
  assert.equal(split.split, true)
  assert.equal(split.hidden, 0)
  assert.deepEqual({ ...split, split: false }, whole)
}))

test('settings respond live, also the tag', () => withItem({}, async ({ page }) => {
  await scrollToProgress(page, -0.1)
  await page.evaluate(() => remco.set({ opacityFrom: 0.5 }))
  await waitForOpacity(page, 0, 0.5)
  const text = await page.$eval(TEXT, el => el.textContent.trim())
  await page.evaluate(() => remco.set({ tag: 'h2', start: 100, end: 100 }))
  await page.waitForSelector(`h2${TEXT}`)
  assert.equal(await page.$eval(TEXT, el => el.textContent.trim()), text)
  await scrollToProgress(page, 1.05)
  await waitForOpacity(page, -1, 1)
}))

test('scrub makes the words follow with a delay', () => withItem({ settings: { scrub: 1 } }, async ({ page }) => {
  await page.waitForTimeout(400) // ScrollTrigger skips the delay just after a page loads
  await scrollToProgress(page, 1.05)
  await page.waitForTimeout(50)
  assert.ok((await opacities(page)).at(-1) < 1)
  await waitForOpacity(page, -1, 1)
}))

test('text at the very bottom of a page still lights up completely', () => withItem({}, async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('.demo').style.paddingBottom = 0
    document.querySelector('#app > div:last-child').remove()
  })
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await waitForOpacity(page, -1, 1)
  await page.evaluate(() => scrollTo(0, 0))
  await waitForOpacity(page, -1, 0.2)
}))

test('with reduced motion the text is simply there', () => withItem({ reducedMotion: true }, async ({ page }) => {
  await scrollToProgress(page, 0)
  assert.equal(await page.locator(`${TEXT}__word`).count(), 0)
  assert.equal(await page.$eval(TEXT, el => getComputedStyle(el).opacity), '1')
}))

test('unmounting while scrolling leaves nothing running', () => withItem({ settings: { scrub: 1 } }, async ({ page }) => {
  await scrollToProgress(page, 0.5)
  await page.evaluate(async () => {
    const word = document.querySelector('.remco-word-fade__word:last-child')
    remco.show(false)
    await new Promise(resolve => setTimeout(resolve, 50))
    window.changes = 0
    new MutationObserver(() => window.changes++).observe(word.parentNode, { subtree: true, attributes: true, childList: true })
  })
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => window.changes), 0)
  assert.equal(await page.locator(TEXT).count(), 0)
}))

test('with blur a word comes into focus while you scroll', () => withItem({ settings: { blur: 8 } }, async ({ page }) => {
  // The blur of a shadow is twice that of a filter.
  const blurs = () => page.$$eval(`${TEXT} .remco-word-fade__word`, words => words.map(word => parseFloat(getComputedStyle(word).textShadow.match(/0px 0px ([\d.]+)px/)[1]) / 2))
  await scrollToProgress(page, 0.5)
  await waitForOpacity(page, 0, 1)
  const middle = await blurs()
  assert.equal(middle[0], 0)
  assert.equal(middle.at(-1), 8)
  await scrollToProgress(page, 1.05)
  await waitForOpacity(page, -1, 1)
  assert.deepEqual([...new Set(await blurs())], [0])
  // Without blur the letters themselves are drawn.
  await page.evaluate(() => window.remco.set({ start: 70, end: 70 }))
  await page.waitForFunction(selector => getComputedStyle(document.querySelector(`${selector} .remco-word-fade__word`)).textShadow === 'none', TEXT)
}))
