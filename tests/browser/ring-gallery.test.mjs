import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { linkedCovers } from './linkedCovers.mjs'

/** Opens the demo in the middle of the screen, 1440 by 600 px, with all pictures drawn. x and y are in px from its middle. */
async function openRing(settings, options) {
  const item = await openItem('ring-gallery', { ...options, settings: { images: linkedCovers, ...settings } })
  const { page } = item
  try {
    await page.evaluate(() => document.querySelector('.remco-ring-gallery').scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(1200)
    const box = await page.locator('.remco-ring-gallery').boundingBox()
    const [middleX, middleY] = [box.x + box.width / 2, box.y + box.height / 2]
    return {
      ...item,
      /** The address of the picture at this place, or '' when there is none. */
      async click(x, y) {
        await page.evaluate(() => history.replaceState(null, '', location.pathname))
        await page.mouse.click(middleX + x, middleY + y)
        return page.evaluate(() => location.hash)
      },
      /** Holds still before letting go, so it doesn't glide on. */
      async drag(x, y) {
        await page.mouse.move(middleX, middleY)
        await page.mouse.down()
        await page.mouse.move(middleX + Math.sign(x) * 10, middleY + Math.sign(y) * 10)
        await page.mouse.move(middleX + Math.sign(x) * 10 + x, middleY + Math.sign(y) * 10 + y, { steps: 5 })
        await page.waitForTimeout(150)
        await page.mouse.up()
        await page.mouse.move(2, 2)
        await page.waitForTimeout(1800)
      },
      press: key => page.evaluate((name) => {
        document.querySelector('.remco-ring-gallery').dispatchEvent(new KeyboardEvent('keydown', { key: name }))
      }, key),
      picture: () => page.locator('.remco-ring-gallery').screenshot(),
      /** The average difference between two screenshots, from 0 to 255. */
      difference: (...pictures) => page.evaluate(async (sources) => {
        const [one, two] = await Promise.all(sources.map(async (source) => {
          const image = new Image()
          image.src = `data:image/png;base64,${source}`
          await image.decode()
          const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
          context.drawImage(image, 0, 0)
          return context.getImageData(0, 0, image.width, image.height).data
        }))
        return one.reduce((sum, value, index) => sum + Math.abs(value - two[index]), 0) / one.length
      }, pictures.map(picture => picture.toString('base64'))),
    }
  } catch (error) {
    await item.close()
    throw error
  }
}

/** The longest time in ms that the drawing stood still, and how many different drawings there were. */
const watch = (page, ms) => page.evaluate(time => new Promise((resolve) => {
  const canvas = document.querySelector('.remco-ring-gallery canvas')
  const small = Object.assign(document.createElement('canvas'), { width: 180, height: 75 })
  const context = small.getContext('2d', { willReadFrequently: true })
  const begin = performance.now()
  let [previous, since, still, changes] = ['', begin, 0, 0]
  requestAnimationFrame(function look(now) {
    context.clearRect(0, 0, 180, 75)
    context.drawImage(canvas, 0, 0, 180, 75)
    const drawing = context.getImageData(0, 0, 180, 75).data.join()
    if (drawing !== previous) [previous, since, changes] = [drawing, now, changes + 1]
    still = Math.max(still, now - since)
    if (now - begin < time) requestAnimationFrame(look)
    else resolve({ still, changes })
  })
}), ms)

test('the pictures and links are in the server HTML', async () => {
  const html = await renderOnServer('ring-gallery')
  assert.equal(html.match(/<img/g).length, 12)
})

test('horizontal: the next card is on the right, and nothing is above or below', async () => {
  const { click, errors, close } = await openRing({ speed: 0 })
  try {
    assert.equal(await click(0, 0), '#low-tide')
    assert.equal(await click(325, 0), '#rooms')
    assert.equal(await click(-325, 0), '#weather')
    assert.equal(await click(0, 260), '')
    assert.equal(await click(0, -260), '')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('vertical: the next card is below, and nothing is on the left or right', async () => {
  const { click, errors, close } = await openRing({ speed: 0, direction: 'vertical' })
  try {
    assert.equal(await click(0, 0), '#low-tide')
    assert.equal(await click(0, 260), '#rooms')
    assert.equal(await click(0, -260), '#weather')
    assert.equal(await click(325, 0), '')
    assert.equal(await click(-325, 0), '')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

// Two cards are 377 px apart.
for (const [direction, x, y] of [['horizontal', -1, 0], ['vertical', 0, -1]]) {
  test(`${direction}: dragging brings another card to the front, exactly in the middle`, async () => {
    const { click, drag, press, picture, difference, errors, close } = await openRing({ speed: 0, direction })
    try {
      const [on, back] = direction === 'horizontal' ? ['ArrowRight', 'ArrowLeft'] : ['ArrowDown', 'ArrowUp']
      const wait = () => new Promise(resolve => setTimeout(resolve, 1800))
      // From the start, the arrow keys end exactly on a card.
      await press(on)
      await press(on)
      await wait()
      const exact = await picture()
      await press(back)
      await press(back)
      await wait()
      assert.ok(await difference(exact, await picture()) > 5)
      await drag(x * 377 * 2.35, y * 377 * 2.35)
      const off = await difference(exact, await picture())
      assert.ok(off < 0.5, `it stopped between two cards: ${off}`)
      assert.equal(await click(0, 0), '#paper-moon')
      assert.deepEqual(errors, [])
    } finally { await close() }
  })
}

test('without steps it stays where you let go', async () => {
  const { click, drag, close } = await openRing({ speed: 0, stepped: false })
  try {
    await drag(-377 * 1.5, 0)
    // Exactly between two cards.
    assert.equal(await click(-100, 0), '#rooms')
    assert.equal(await click(100, 0), '#paper-moon')
  } finally { await close() }
})

test('stepped waits at every card, flowing never does, and reduced motion stands still', async () => {
  const { page, errors, close } = await openRing({ speed: 0.5, stepped: true })
  try {
    // A card takes 2 seconds, of which it stands still for 0.9.
    const stepped = await watch(page, 3200)
    assert.ok(stepped.still > 600 && stepped.still < 1500 && stepped.changes > 20, JSON.stringify(stepped))
    await page.evaluate(() => window.remco.set({ images: window.__settings.images, speed: 0.5, stepped: false }))
    const flowing = await watch(page, 2500)
    assert.ok(flowing.still < 300 && flowing.changes > 20, JSON.stringify(flowing))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(300)
    const before = await page.locator('.remco-ring-gallery').screenshot()
    await page.waitForTimeout(500)
    assert.ok(before.equals(await page.locator('.remco-ring-gallery').screenshot()))
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('cards get smaller when the ring is too small, so every picture is there', async () => {
  const { click, press, errors, close } = await openRing({ speed: 0, smoothing: 0, ringSize: 100, cardSize: 100 })
  try {
    // At their own size, the front card would cover its neighbours.
    assert.equal(await click(144, 0), '#rooms')
    assert.equal(await click(-144, 0), '#weather')
    const seen = new Set()
    for (let turn = 0; turn < 12; turn++) {
      seen.add(await click(0, 0))
      await press('ArrowRight')
      await new Promise(resolve => setTimeout(resolve, 60))
    }
    assert.equal(seen.size, 12, [...seen].join(' '))
    assert.ok(!seen.has(''))
    assert.equal(await click(0, 0), '#low-tide')
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('a few pictures come round more than once', async () => {
  const { page, click, errors, close } = await openRing({ speed: 0 })
  try {
    await page.evaluate(() => {
      const images = [...document.querySelectorAll('.remco-ring-gallery a')].slice(0, 2)
        .map(link => ({ src: link.querySelector('img').src, alt: '', href: link.getAttribute('href') }))
      window.remco.set({ speed: 0, images })
    })
    await page.waitForTimeout(900)
    assert.equal(await click(0, 0), '#low-tide')
    assert.equal(await click(325, 0), '#rooms')
    assert.equal(await click(-325, 0), '#rooms')
    assert.deepEqual(errors, [])
  } finally { await close() }
})
