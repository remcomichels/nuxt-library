import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem } from '../../scripts/browser.mjs'

/** What a theme switch does: the pages in these tests start dark. */
const turn = (page, scheme) => page.evaluate((value) => {
  document.documentElement.style.colorScheme = value
  document.body.style.background = value === 'light' ? '#f1f2ee' : '#0e0e0e'
  document.body.style.color = value === 'light' ? '#0e0e0e' : '#f1f2ee'
}, scheme)

async function withItem(name, options, run) {
  const item = await openItem(name, options)
  try {
    await item.page.evaluate(() => document.querySelector('main > *').scrollIntoView({ block: 'center' }))
    await item.page.waitForTimeout(600)
    await run(item.page)
    assert.deepEqual(item.errors.filter(error => !error.includes('willReadFrequently')), [])
  } finally { await item.close() }
}

/** Average brightness, 0 to 255, of the visible pixels of a canvas. */
const brightness = (page, selector) => page.evaluate((selector) => {
  const canvas = document.querySelector(selector)
  const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d')
  copy.drawImage(canvas, 0, 0)
  const { data } = copy.getImageData(0, 0, canvas.width, canvas.height)
  let [sum, weight] = [0, 0]
  for (let i = 0; i < data.length; i += 4) {
    sum += (data[i] + data[i + 1] + data[i + 2]) / 3 * data[i + 3]
    weight += data[i + 3]
  }
  return weight ? sum / weight : NaN
}, selector)

test('the orb is light on a dark page and dark on a light one, also when it stands still', async () => {
  for (const paused of [false, true]) {
    await withItem('thinking-orb', { settings: { paused } }, async (page) => {
      const dark = await brightness(page, '.remco-thinking-orb')
      await turn(page, 'light')
      await page.waitForTimeout(150)
      const light = await brightness(page, '.remco-thinking-orb')
      assert.ok(dark > 128 && light < 128 && light < dark - 25, `${dark} to ${light}`)
      await turn(page, 'dark')
      await page.waitForTimeout(150)
      assert.ok(await brightness(page, '.remco-thinking-orb') > light + 25)
    })
  }
})

test('metal letters get darker on a light page', async () => {
  await withItem('liquid-metal', { settings: { look: 'text', speed: 0 } }, async (page) => {
    const dark = await brightness(page, '.remco-liquid-metal canvas')
    await turn(page, 'light')
    await page.waitForTimeout(300)
    assert.ok(await brightness(page, '.remco-liquid-metal canvas') < dark - 25)
  })
})

test('pictures in a 3D gallery fade into the new background', async () => {
  await withItem('ring-gallery', { settings: { speed: 0, idle: 0 } }, async (page) => {
    await page.waitForTimeout(1500)
    const look = async () => (await page.locator('.remco-card-stage').first().screenshot()).toString('base64')
    const mean = async source => page.evaluate(async (source) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${source}`)).blob())
      const pen = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }).getContext('2d')
      pen.drawImage(image, 0, 0, 40, 40)
      return pen.getImageData(0, 0, 40, 40).data.reduce((sum, value) => sum + value, 0) / 6400
    }, source)
    const dark = await mean(await look())
    await turn(page, 'light')
    await page.waitForTimeout(500)
    assert.ok(await mean(await look()) > dark + 50)
  })
})

test('details, messages and gooey shapes turn along', async () => {
  const background = (page, selector) => page.evaluate(selector => getComputedStyle(document.querySelector(selector)).backgroundColor, selector)
  await withItem('modal-cards', {}, async (page) => {
    assert.equal(await background(page, '.remco-modal-cards__fill'), 'rgb(23, 23, 23)')
    await turn(page, 'light')
    assert.equal(await background(page, '.remco-modal-cards__fill'), 'rgb(250, 250, 248)')
  })
  await withItem('gooey-menu', {}, async (page) => {
    const colour = () => page.evaluate(() => getComputedStyle(document.querySelector('.remco-gooey-menu')).color)
    assert.equal(await colour(), 'rgb(241, 242, 238)')
    await turn(page, 'light')
    assert.equal(await colour(), 'rgb(14, 14, 14)')
  })
})
