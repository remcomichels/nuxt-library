// What the tests of the gooey components share.

/** Counts frames, so a test can see whether the drawing stops. */
export const countFrames = page => page.evaluate(() => {
  window.frameCount = 0
  const request = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
})

export const framesDuring = (page, ms) => page.evaluate(async (wait) => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, wait))
  return window.frameCount - before
}, ms)

/** The middle of every drop, on the screen. */
export const drops = page => page.evaluate(() => [...document.querySelectorAll('.remco-goo-layer rect')].map((rect) => {
  const { x, y, width, height } = rect.getBoundingClientRect()
  return { x: x + width / 2, y: y + height / 2, width, height }
}))

export const middle = (page, selector) => page.locator(selector).evaluateAll(all => all.map((element) => {
  const { x, y, width, height } = element.getBoundingClientRect()
  return { x: x + width / 2, y: y + height / 2, width, height }
}))

/** The largest distance between the drops and the elements they belong to. */
export const offBy = (some, others) => Math.max(...some.map((drop, i) => Math.hypot(drop.x - others[i].x, drop.y - others[i].y)))

export const showDemo = page => page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
