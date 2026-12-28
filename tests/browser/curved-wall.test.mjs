import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrangeWall, fitWall, pictureAt, placeOf, sizesOf } from '../../library/curved-wall/wall.ts'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const BASE = { count: 12, cardSize: 22, ratio: 1.7, gap: 8, direction: 'sideways', alternate: true, shape: 'sphere', curve: -85, shift: 0, tilt: 0, closeness: 50 }
const VIEW = { width: 760, height: 471, side: 471, flow: 0, x: 0, y: 0 }

/** Bright pictures of one colour each, so a dark pixel is a hole in the wall. */
const COLOURS = Array.from({ length: 12 }, (_, index) => [255 - (index % 3) * 60, 100 + (index % 4) * 50, 90 + (index % 5) * 40])
const images = COLOURS.map(([r, g, b], index) => ({
  src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="rgb(${r},${g},${b})"/></svg>`)}`,
  alt: `Picture ${index}`,
  href: `#p${index}`,
}))
const PLAIN = { images, gap: 0, rounding: 0 }

async function openWall(settings, options) {
  const item = await openItem('curved-wall', { ...options, settings: { ...PLAIN, ...settings } })
  const { page } = item
  const stage = page.locator('.remco-curved-wall')
  await stage.evaluate(el => el.scrollIntoView({ block: 'center' }))
  // Every picture is loaded and has faded in.
  await page.waitForTimeout(1500)

  /** Takes a picture of a part of the gallery and reads it in the page. Sizes are in CSS px. */
  async function look(clip, read) {
    const box = await stage.boundingBox()
    const shot = await page.screenshot({ scale: 'css', clip: { x: box.x + clip.x, y: box.y + clip.y, width: clip.width, height: clip.height } })
    return page.evaluate(async ({ data, read }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
      context.drawImage(image, 0, 0)
      const bytes = context.getImageData(0, 0, image.width, image.height).data
      if (read === 'pixels') return Array.from({ length: bytes.length / 4 }, (_, index) => [...bytes.slice(index * 4, index * 4 + 3)])
      const dark = (left, top, width, height) => {
        let count = 0
        for (let y = top; y < top + height; y++) {
          for (let x = left; x < left + width; x++) {
            const at = (y * image.width + x) * 4
            if (Math.max(bytes[at], bytes[at + 1], bytes[at + 2]) < 45) count++
          }
        }
        return count / (width * height)
      }
      const [right, bottom] = [image.width - 40, image.height - 40]
      return {
        corners: Math.max(...[[0, 0], [right, 0], [0, bottom], [right, bottom]].map(([x, y]) => dark(x, y, 40, 40))),
        all: dark(0, 0, image.width, image.height),
      }
    }, { data: shot.toString('base64'), read })
  }

  const pixels = clip => look(clip, 'pixels')

  /** How much of the emptiest corner, and of the whole frame, is not covered. */
  async function holes() {
    const { width, height } = await stage.boundingBox()
    return look({ x: 0, y: 0, width: Math.floor(width), height: Math.floor(height) }, 'holes')
  }

  async function middle() {
    const { width, height } = await stage.boundingBox()
    const [colour] = await pixels({ x: Math.round(width / 2), y: Math.round(height / 2), width: 1, height: 1 })
    return COLOURS.findIndex(own => own.every((value, index) => Math.abs(value - colour[index]) < 8))
  }

  return { ...item, stage, pixels, holes, middle, set: next => page.evaluate(next => window.remco.set(next), { ...PLAIN, ...next }) }
}

/** How many px a line of pixels moved to the right or down. */
function shiftOf(before, after) {
  let best = 0
  let least = Infinity
  for (let shift = -150; shift <= 150; shift++) {
    let [difference, count] = [0, 0]
    for (let at = Math.max(0, -shift); at < Math.min(before.length, before.length - shift); at++, count++) {
      difference += Math.abs(before[at][0] - after[at + shift][0]) + Math.abs(before[at][1] - after[at + shift][1]) + Math.abs(before[at][2] - after[at + shift][2])
    }
    if (difference / count < least) [best, least] = [shift, difference / count]
  }
  return best
}

for (const width of [390, 760, 1600]) {
  test(`the wall fills the frame at ${width}px with every extreme curve and tilt`, async () => {
    const { page, errors, close, holes, set } = await openWall({ speed: 0 }, { width })
    try {
      let turn = 0
      for (const shape of ['sphere', 'barrel']) {
        for (const curve of [-100, 0, 100]) {
          for (const tilt of [-45, 0, 45]) {
            for (const closeness of [30, 100]) {
              const direction = turn++ % 2 ? 'up' : 'sideways'
              await set({ speed: 0, shape, curve, tilt, closeness, direction })
              await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
              const { corners, all } = await holes()
              const about = JSON.stringify({ shape, curve, tilt, closeness, direction, corners, all })
              assert.ok(corners < 0.25, `empty corner: ${about}`)
              // Straight cards on a sphere leave thin wedges between them.
              assert.ok(all < 0.09, `holes: ${about}`)
            }
          }
        }
      }
      assert.deepEqual(errors, [])
    } finally { await close() }
  })
}

test('it goes on forever, however far you drag it', async () => {
  const { page, errors, close, stage, holes, pixels } = await openWall({ speed: 0 }, { width: 760 })
  try {
    const { x, y, width, height } = await stage.boundingBox()
    const all = { x: 0, y: 200, width: 700, height: 4 }
    const before = await pixels(all)
    for (let turn = 0; turn < 12; turn++) {
      await page.mouse.move(x + width - 20, y + height - 20)
      await page.mouse.down()
      await page.mouse.move(x + width / 2, y + height / 2, { steps: 3 })
      await page.mouse.move(x + 20, y + 20, { steps: 3 })
      await page.mouse.up()
    }
    await page.waitForTimeout(1500)
    const { corners, all: empty } = await holes()
    assert.ok(corners < 0.25 && empty < 0.09, `${corners} ${empty}`)
    assert.notDeepEqual(await pixels(all), before, 'it did move')
    assert.deepEqual(errors, [])
  } finally { await close() }

  // Much further than anyone drags. The number of cards stays the same, and none is there twice.
  const near = arrangeWall(VIEW, BASE, fitWall(VIEW, BASE)).cards
  for (const move of [{ x: 40000.4 }, { x: -40000.4 }, { y: 30000.3 }, { y: -30000.3 }, { flow: 99999.7 }]) {
    const { cards } = arrangeWall({ ...VIEW, ...move }, BASE, fitWall(VIEW, BASE))
    assert.ok(Math.abs(cards.length - near.length) < near.length * 0.2, `${near.length} became ${cards.length}`)
    assert.equal(new Set(cards.map(card => card.key)).size, cards.length)
  }
})

test('it moves the way you choose, and every other row goes back', async () => {
  const flat = { shape: 'barrel', curve: 0, closeness: 1, cardSize: 30, ratio: 1, speed: 0.4 }
  const { page, close, stage, pixels, set } = await openWall({ ...flat, alternate: false }, { width: 760 })
  try {
    const { width, height } = await stage.boundingBox()
    const step = height * 0.3
    const row = offset => ({ x: 0, y: Math.round(height / 2 + offset * step), width: Math.floor(width), height: 1 })
    const column = offset => ({ x: Math.round(width / 2 + offset * step), y: 0, width: 1, height: Math.floor(height) })
    async function moves(lines) {
      await page.waitForTimeout(300)
      const before = []
      for (const line of lines) before.push(await pixels(line))
      await page.waitForTimeout(150)
      const after = []
      for (const line of lines) after.push(await pixels(line))
      return lines.map((_, index) => shiftOf(before[index], after[index]))
    }
    const same = await moves([row(0), row(1)])
    assert.ok(same[0] < -3 && same[1] < -3, `sideways: both rows to the left, got ${same}`)
    await set({ ...flat, alternate: true })
    const opposite = await moves([row(0), row(1)])
    assert.ok(opposite[0] < -3 && opposite[1] > 3, `alternate rows, got ${opposite}`)
    await set({ ...flat, direction: 'up', alternate: false })
    const up = await moves([column(0), column(1)])
    assert.ok(up[0] < -3 && up[1] < -3, `up: both columns up, got ${up}`)
    await set({ ...flat, direction: 'up', alternate: true })
    const columns = await moves([column(0), column(1)])
    assert.ok(columns[0] < -3 && columns[1] > 3, `alternate columns, got ${columns}`)
    await set({ ...flat, paused: true })
    assert.deepEqual(await moves([row(0)]), [0], 'paused')
  } finally { await close() }
})

test('equal pictures never touch', () => {
  for (const direction of ['sideways', 'up']) {
    for (const count of [3, 4, 5, 6, 7, 12]) {
      for (const alternate of [false, true]) {
        // With three pictures there are not enough for rows that pass each other.
        if (alternate && count === 3) continue
        for (const shift of [0, 0.3, 0.5, 1]) {
          for (const flow of [0, 0.25, 1.4, 7.9]) {
            const settings = { ...BASE, count, direction, alternate, shift }
            const view = { ...VIEW, flow }
            const { stepX, stepY } = sizesOf(view, settings)
            const cells = []
            for (let column = -14; column <= 14; column++) {
              for (let row = -14; row <= 14; row++) {
                const image = pictureAt(direction === 'up' ? column : row, direction === 'up' ? row : column, settings)
                cells.push({ column, row, image, ...placeOf(column, row, view, settings) })
              }
            }
            // Every card in the middle, against every card around it.
            for (const one of cells.filter(({ column, row }) => Math.abs(column) < 5 && Math.abs(row) < 5)) {
              for (const two of cells) {
                if (one.image !== two.image || one === two) continue
                // How much of a card their sides share. 0 is only a corner, which three pictures can't avoid.
                const beside = 1 - Math.abs(one.x - two.x) / stepX
                const above = 1 - Math.abs(one.y - two.y) / stepY
                const least = count === 3 ? 0.001 : -0.001
                assert.ok(!(beside > least && above > -0.001) && !(above > least && beside > -0.001), JSON.stringify({ direction, count, alternate, shift, flow, one, two }))
              }
            }
          }
        }
      }
    }
  }
})

test('Tab brings every picture to the middle, also those in other rows, and arrows move it on', async () => {
  const { page, errors, close, middle } = await openWall({}, { width: 760 })
  try {
    for (const direction of ['sideways', 'up']) {
      await page.evaluate(direction => window.remco.set({ ...window.__settings, direction }), direction)
      await page.evaluate(() => document.activeElement.blur())
      for (let index = 0; index < 4; index++) {
        if (index === 0) await page.evaluate(() => document.querySelector('.remco-curved-wall a').focus({ focusVisible: true }))
        else await page.keyboard.press('Tab')
        await page.waitForTimeout(1600)
        assert.equal(await middle(), index, `${direction}: picture ${index}`)
      }
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(1600)
      assert.notEqual(await middle(), 3)
    }
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('a click opens the picture that you see there', async () => {
  const { page, close, stage, middle } = await openWall({ speed: 0 }, { width: 760 })
  try {
    const { x, y, width, height } = await stage.boundingBox()
    const seen = await middle()
    assert.ok(seen >= 0)
    await page.mouse.click(x + width / 2, y + height / 2)
    assert.equal(await page.evaluate(() => location.hash), `#p${seen}`)
  } finally { await close() }
})

test('reduced motion: the wall is there and stands still, but you can drag it', async () => {
  const { page, close, stage, pixels, holes } = await openWall({ speed: 2 }, { width: 760, reducedMotion: true })
  try {
    const all = { x: 0, y: 200, width: 700, height: 4 }
    const before = await pixels(all)
    await page.waitForTimeout(400)
    assert.deepEqual(await pixels(all), before)
    assert.ok((await holes()).corners < 0.25)
    const { x, y } = await stage.boundingBox()
    await page.mouse.move(x + 400, y + 200)
    await page.mouse.down()
    await page.mouse.move(x + 300, y + 170, { steps: 5 })
    await page.mouse.up()
    await page.waitForTimeout(200)
    assert.notDeepEqual(await pixels(all), before)
  } finally { await close() }
})

test('the pictures are in the server HTML, with links', async () => {
  const html = await renderOnServer('curved-wall')
  assert.equal(html.match(/<img /g).length, 12)
  assert.match(html, /href="#low-tide"/)
})
