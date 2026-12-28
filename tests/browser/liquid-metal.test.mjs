import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const open = async (options = {}) => {
  const item = await openItem('liquid-metal', { settings: {}, ...options })
  await item.page.evaluate(() => {
    window.frameCount = 0
    const request = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (callback) => { window.frameCount++; return request(callback) }
    document.querySelector('main').scrollIntoView({ block: 'center' })
    // Colours of the canvas, at a place in px from the top left corner of the shape.
    window.look = (points) => {
      const canvas = document.querySelector('.remco-liquid-metal canvas')
      const root = canvas.parentElement
      const density = canvas.width / canvas.offsetWidth
      const room = (canvas.offsetWidth - root.offsetWidth) / 2
      return points.map(([x, y]) => [...canvas.getContext('2d').getImageData(Math.round((x + room) * density), Math.round((y + room) * density), 1, 1).data])
    }
    window.picture = () => document.querySelector('.remco-liquid-metal canvas').toDataURL()
  })
  await item.page.waitForTimeout(500)
  return item
}
const framesDuring = (page, ms) => page.evaluate(async (wait) => {
  const before = window.frameCount
  await new Promise(resolve => setTimeout(resolve, wait))
  return window.frameCount - before
}, ms)

// Chrome gives advice when a test reads the pixels of a canvas. That is not about the component.
const real = errors => errors.filter(error => !error.includes('willReadFrequently'))

test('the content is in the server HTML, with still metal around it', async () => {
  const html = await renderOnServer('liquid-metal')
  assert.match(html, /Start a project/)
  assert.doesNotMatch(html, /is-ready/)
})

test('a ring is metal at the edge and empty inside, and it flows', async () => {
  const { page, errors, close } = await open({ settings: { thickness: 6, glow: 0 } })
  try {
    const [edge, inside, outside] = await page.evaluate(() => {
      const { offsetWidth: width, offsetHeight: height } = document.querySelector('.remco-liquid-metal')
      return window.look([[width / 2, 3], [width / 2, height / 2], [width / 2, -10]])
    })
    assert.equal(edge[3], 255)
    assert.equal(inside[3], 0)
    assert.equal(outside[3], 0)
    const before = await page.evaluate(() => window.picture())
    await page.waitForTimeout(200)
    assert.notEqual(await page.evaluate(() => window.picture()), before)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(200)
    assert.equal(await framesDuring(page, 200), 0, 'no frames off-screen')
    assert.deepEqual(real(errors), [])
  } finally { await close() }
})

test('solid metal stays light enough for its text, whatever flows by', async () => {
  const { page, close } = await open({ settings: { look: 'solid', scale: 0.7, speed: 4 } })
  try {
    let darkest = 1
    for (let i = 0; i < 12; i++) {
      const colors = await page.evaluate(() => {
        const { offsetWidth: width, offsetHeight: height } = document.querySelector('.remco-liquid-metal')
        return window.look([0.25, 0.4, 0.5, 0.6, 0.75].map(x => [width * x, height / 2]))
      })
      for (const [red, green, blue] of colors) {
        const [r, g, b] = [red, green, blue].map(part => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4))
        darkest = Math.min(darkest, 0.2126 * r + 0.7152 * g + 0.0722 * b)
      }
      await page.waitForTimeout(150)
    }
    // #14141a has a luminance of 0.007.
    const contrast = (darkest + 0.05) / 0.057
    assert.ok(contrast > 4.5, `contrast ${contrast.toFixed(1)}`)
  } finally { await close() }
})

test('letters are drawn in the same place as the real text, also in lines', async () => {
  const { page, close } = await open({ settings: { look: 'text' }, width: 390 })
  try {
    const result = await page.evaluate(() => {
      const canvas = document.querySelector('.remco-liquid-metal canvas')
      const { width, height } = canvas
      const { data } = canvas.getContext('2d').getImageData(0, 0, width, height)
      let [left, right, top, bottom] = [width, 0, height, 0]
      for (let i = 3, n = 0; i < data.length; i += 4, n++) {
        if (data[i] < 128) continue
        const [x, y] = [n % width, Math.floor(n / width)]
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
      }
      const density = width / canvas.offsetWidth
      const text = document.querySelector('.remco-liquid-metal__content').getBoundingClientRect()
      return { width: (right - left) / density, height: (bottom - top) / density, text: { width: text.width, height: text.height } }
    })
    assert.ok(result.width > result.text.width * 0.85 && result.width < result.text.width * 1.02, JSON.stringify(result))
    assert.ok(result.height > result.text.height * 0.55 && result.height < result.text.height * 1.05, JSON.stringify(result))
    assert.equal(await page.locator('.remco-liquid-metal__content').innerText(), 'Heavy metal')
  } finally { await close() }
})

test('the metal reaches for the pointer and lets go again', async () => {
  const { page, close } = await open({ settings: { glow: 0, speed: 0 } })
  try {
    const box = await page.locator('.remco-liquid-metal').boundingBox()
    const above = () => page.evaluate(() => window.look([[document.querySelector('.remco-liquid-metal').offsetWidth / 2, -2]])[0][3])
    assert.equal(await above(), 0)
    await page.mouse.move(box.x + box.width / 2, box.y - 4)
    await page.waitForTimeout(700)
    assert.ok(await above() > 200)
    await page.mouse.move(5, 5)
    await page.waitForTimeout(1200)
    assert.equal(await above(), 0)
  } finally { await close() }
})

test('a neighbour catches the light, and a wrong selector does no harm', async () => {
  const { page, errors, close } = await open({ settings: { reflect: '.near', glow: 1.5 } })
  try {
    const light = () => page.evaluate(() => window.look([[-13, 28]])[0][3])
    const lit = await light()
    await page.evaluate(() => window.remco.set({ reflect: '.near >', glow: 1.5 }))
    await page.waitForTimeout(200)
    assert.ok(lit > await light() + 20)
    assert.deepEqual(real(errors), [])
  } finally { await close() }
})

test('reduced motion: metal that stands still', async () => {
  const { page, close } = await open({ reducedMotion: true })
  try {
    assert.ok(await page.locator('.remco-liquid-metal.is-ready').isVisible())
    assert.equal(await framesDuring(page, 200), 0)
    const before = await page.evaluate(() => window.picture())
    await page.waitForTimeout(200)
    assert.equal(await page.evaluate(() => window.picture()), before)
  } finally { await close() }
})

test('unmounting leaves nothing running, and it can come back', async () => {
  const { page, errors, close } = await open()
  try {
    await page.evaluate(() => window.remco.show(false))
    await page.waitForTimeout(100)
    assert.equal(await framesDuring(page, 200), 0)
    await page.evaluate(() => window.remco.show(true))
    await page.waitForTimeout(500)
    assert.ok(await page.locator('.remco-liquid-metal.is-ready').isVisible())
    assert.deepEqual(real(errors), [])
  } finally { await close() }
})

test('a piece copies the shared drawing', async () => {
  const { page, errors, close } = await open()
  try {
    const contexts = await page.evaluate(() => {
      const canvases = [...document.querySelectorAll('.remco-liquid-metal canvas')]
      return canvases.filter(canvas => canvas.getContext('webgl2')).length
    })
    assert.equal(contexts, 0, 'a piece has no WebGL canvas of its own')
    assert.deepEqual(real(errors), [])
  } finally { await close() }
})
