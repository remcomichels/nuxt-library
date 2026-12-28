import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGlobe, MOST_CARDS } from '../../library/card-globe/globe.ts'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'
import { linkedCovers } from './linkedCovers.mjs'

const COVERS = ['low-tide', 'rooms', 'paper-moon', 'field-notes', 'soft-landing', 'static', 'slow-machine', 'north-side', 'garden-wall', 'echo', 'harbour', 'weather']
// Standing still and seen from far away, so a place on the globe is easy to work out.
const STILL = { images: linkedCovers, speed: 0, tilt: 0, closeness: 1, smoothing: 0, size: 90, cardSize: 14, gap: 9 }
const globeOf = ({ size, cardSize, gap, ratio = 1 }, pictures = 12) => createGlobe({ width: cardSize / (size / 2), ratio, gap: gap / 100, pictures })

async function openGlobe(settings, options) {
  const item = await openItem('card-globe', { width: 800, settings: { ...STILL, ...settings }, ...options })
  const { page } = item
  try {
    // A colour that is in none of the covers.
    await page.addStyleTag({ content: '.remco-card-globe.remco-card-globe.remco-card-globe { background: #f0f }' })
    await page.evaluate(() => document.querySelector('.remco-card-globe').scrollIntoView({ block: 'center' }))
    await page.waitForSelector('.remco-card-globe.is-ready')
    await page.waitForTimeout(1200)
    const box = await page.locator('.remco-card-globe').boundingBox()
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const side = Math.min(box.width, box.height)
    const radius = side * (settings?.size ?? STILL.size) / 200
    return {
      ...item,
      side,
      radius,
      /** Which picture is here? In px from the middle, up is positive. */
      at: (x = 0, y = 0) => page.evaluate(([clientX, clientY]) => {
        history.replaceState(null, '', location.pathname)
        const canvas = document.querySelector('.remco-card-globe canvas')
        // A click right after a drag does nothing. Pressing another button ends that.
        canvas.dispatchEvent(new PointerEvent('pointerdown', { button: 2, isPrimary: true, bubbles: true }))
        canvas.dispatchEvent(new MouseEvent('click', { clientX, clientY, bubbles: true }))
        return location.hash.slice(1)
      }, [middle.x + x, middle.y - y]),
      async press(x = 0, y = 0) {
        await page.mouse.move(middle.x + x, middle.y + y)
        await page.mouse.down()
        // The first few px only decide that it is a drag. The next move counts from here.
        await page.mouse.move(middle.x + x + 8, middle.y + y)
      },
      async drag(x, y) {
        await page.mouse.move(middle.x + 8 + x, middle.y + y, { steps: 4 })
        await page.waitForTimeout(150)
      },
      picture: async () => (await page.locator('.remco-card-globe').screenshot()).toString('base64'),
    }
  } catch (error) {
    await item.close()
    throw error
  }
}

/** Width, height and surface of everything that is not the background, in CSS px. */
const outline = (page, picture) => page.evaluate(async (source) => {
  const image = new Image()
  image.src = `data:image/png;base64,${source}`
  await image.decode()
  const { width, height } = image
  const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, width, height)
  let [left, right, top, bottom, surface] = [width, 0, height, 0, 0]
  for (let index = 0; index < width * height; index++) {
    // The corner is background.
    if ([0, 1, 2].every(channel => Math.abs(data[index * 4 + channel] - data[channel]) < 30)) continue
    const [x, y] = [index % width, Math.floor(index / width)]
    ;[left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)]
    surface++
  }
  return { width: (right - left + 1) / 2, height: (bottom - top + 1) / 2, surface: surface / 4 }
}, picture)

/** Part of the picture that is clearly different. */
const difference = (page, one, two) => page.evaluate(async (sources) => {
  const [a, b] = await Promise.all(sources.map(async (source) => {
    const image = new Image()
    image.src = `data:image/png;base64,${source}`
    await image.decode()
    const { width, height } = image
    const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, width, height).data
  }))
  let count = 0
  for (let index = 0; index < a.length; index++) if (Math.abs(a[index] - b[index]) > 24) count++
  return count / a.length
}, [one, two])

const near = (value, wanted, part = 0.02) => assert.ok(Math.abs(value - wanted) <= wanted * part, `${value} should be about ${wanted}`)

/** The card of this row that is at the front after turning, by the maths alone. */
function atFront(globe, row, turned, direction = 1) {
  const away = angle => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))
  return globe.cards.filter(card => card.row === row).map(card => ({ card, off: away(card.longitude - turned * globe.step * direction) })).sort((a, b) => a.off - b.off)[0]
}

test('the number of cards is bounded, every picture is used and the same ones are not side by side', () => {
  for (const pictures of [3, 7, 12, 24, 60, 200, 300]) {
    for (const ratio of [0.5, 1, 1.6, 2]) {
      for (const width of [0.02, 0.2, 0.4, 1, 3]) {
        const { cards } = createGlobe({ width, ratio, gap: 0.09, pictures })
        const name = `${pictures} pictures, ratio ${ratio}, width ${width}`
        assert.ok(cards.length <= MOST_CARDS, `${name}: ${cards.length} cards`)
        assert.equal(new Set(cards.map(card => card.image)).size, pictures, name)
        const equator = cards.filter(card => card.row === 0)
        assert.equal(new Set(equator.map(card => card.image)).size, Math.min(pictures, equator.length), name)
        equator.forEach((card, index) => assert.notEqual(card.image, equator[(index + 1) % equator.length].image, name))
      }
    }
  }
  assert.ok(createGlobe({ width: 0.3, ratio: 1, gap: 0.1, pictures: 5000 }).cards.length <= MOST_CARDS)
})

test('the rows go from pole to pole without cards on top of each other', () => {
  for (const ratio of [0.6, 1, 1.6]) {
    const { cards, width, height } = createGlobe({ width: 0.25, ratio, gap: 0.09, pictures: 12 })
    const rows = [...new Set(cards.map(card => card.row))].sort((a, b) => a - b)
    assert.equal(rows.length % 2, 1)
    assert.ok(Math.abs(cards.find(card => card.row === rows.at(-1)).latitude - Math.PI / 2) < 1e-9)
    for (const row of rows.slice(1, -1)) {
      const list = cards.filter(card => card.row === row)
      const { latitude, scale } = list[0]
      assert.ok(list.length * width * scale < 2 * Math.PI * Math.cos(latitude), `row ${row}`)
      const above = cards.find(card => card.row === row + 1)
      if (row + 1 < rows.at(-1)) assert.ok(above.latitude - latitude > height)
    }
  }
})

test('all pictures are in the server HTML', async () => {
  const html = await renderOnServer('card-globe')
  assert.equal(html.match(/<img/g).length, 12)
  assert.match(html, /Low Tide/)
})

test('the first picture is in the middle and the globe is round and as large as its size', async () => {
  const { page, errors, side, close, at, picture } = await openGlobe({ gap: 0, rounding: 0, dim: 0 })
  try {
    assert.equal(await at(), COVERS[0])
    const flat = await outline(page, await picture())
    near(flat.width, side * 0.9)
    near(flat.height, side * 0.9)
    near(flat.surface, Math.PI * (side * 0.45) ** 2, 0.04)

    // From close by you see less of the globe, so its outline is smaller.
    await page.evaluate(settings => window.remco.set(settings), { ...STILL, gap: 0, rounding: 0, dim: 0, size: 120, closeness: 40 })
    await page.waitForTimeout(500)
    const [radius, eye] = [side * 0.6, side * 1.5]
    const seen = 2 * eye * radius / Math.sqrt((eye + radius) ** 2 - radius ** 2)
    const round = await outline(page, await picture())
    near(round.width, seen)
    near(round.height, seen)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('dragging sideways turns the globe', async () => {
  const { page, errors, radius, close, at, press, drag } = await openGlobe()
  try {
    const globe = globeOf(STILL)
    await press()
    await drag(-radius * globe.step, 0)
    await page.mouse.up()
    assert.equal(await at(), COVERS[1])
    await press()
    await drag(radius * globe.step * 2, 0)
    await page.mouse.up()
    assert.equal(await at(), COVERS[globe.cards.filter(card => card.row === 0).at(-1).image])
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('dragging down shows the row above, and leaning stops before the pole', async () => {
  const { page, errors, radius, close, at, press, drag, picture } = await openGlobe()
  try {
    const globe = globeOf(STILL)
    const { card, off } = atFront(globe, 1, 0)
    assert.ok(off < globe.width / 2, 'the test needs a card here')
    await press()
    await drag(0, radius * card.latitude)
    await page.mouse.up()
    assert.equal(await at(), COVERS[card.image])

    // 150 degrees further, in two drags.
    for (let turn = 0; turn < 2; turn++) {
      await press(0, -150)
      await drag(0, radius * 1.3)
      await page.mouse.up()
    }
    // At 80 degrees the pole is 10 degrees above the middle.
    const pole = globe.cards.find(other => other.latitude > 1.57)
    assert.equal(await at(0, radius * Math.sin(Math.PI / 18)), COVERS[pole.image])

    // While dragging, no card is lifted, so the pictures can be compared.
    await press()
    await page.waitForTimeout(300)
    const limit = await picture()
    await drag(0, 120)
    assert.ok(await difference(page, await picture(), limit) < 0.001)
    // Dragging back works at once.
    await drag(0, 100)
    assert.ok(await difference(page, await picture(), limit) > 0.03)
    await page.mouse.up()
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('with alternate, neighbouring rows turn in opposite directions', async () => {
  const globe = globeOf(STILL)
  // The row above has a card at the front, and it is not the one that would be there without alternate.
  const TURN = [2, 3, 4, 5, 6, 7, 8, 9].find((turn) => {
    const { card, off } = atFront(globe, 1, turn, -1)
    return off * Math.cos(card.latitude) < globe.width / 3 && atFront(globe, 1, turn).card.image !== card.image
  })
  const { page, errors, radius, close, at, press, drag } = await openGlobe({ alternate: true })
  try {
    await press()
    await drag(-radius * globe.step * TURN, 0)
    await page.mouse.up()
    const same = atFront(globe, 1, TURN).card
    const { card } = atFront(globe, 1, TURN, -1)
    const y = Math.sin(card.latitude) * radius
    assert.equal(await at(), COVERS[TURN])
    assert.equal(await at(0, y), COVERS[card.image])

    await page.evaluate(settings => window.remco.set(settings), STILL)
    await page.waitForTimeout(300)
    assert.equal(await at(0, y), COVERS[same.image])
    assert.deepEqual(errors, [])
  } finally { await close() }
})

for (const alternate of [false, true]) {
  test(`Tab brings every picture into sight, also those that are not on the equator${alternate ? ', with alternate' : ''}`, async () => {
    const images = Array.from({ length: 60 }, (_, index) => ({ src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="#36c"/></svg>')}`, alt: `Picture ${index}`, href: `#p${index}` }))
    const { page, errors, radius, close, at, press, drag } = await openGlobe({ images, alternate })
    try {
      const globe = globeOf(STILL, 60)
      assert.ok(globe.cards.filter(card => card.row === 0).length < 50, 'the test needs pictures outside the equator')
      // Nearly on its head first: the globe has to lean back too.
      await press(0, -150)
      await drag(0, radius * 1.3)
      await page.mouse.up()
      await page.mouse.move(2, 2)
      const missing = []
      for (let index = 0; index < images.length; index++) {
        await page.keyboard.press('Tab')
        await page.waitForTimeout(60)
        // In the middle column, at most 25 degrees up or down.
        const seen = []
        for (let angle = -26; angle <= 26; angle += 4) seen.push(await at(0, radius * Math.sin(angle * Math.PI / 180)))
        if (!seen.includes(`p${index}`)) missing.push(index)
      }
      assert.deepEqual(missing, [])
      assert.deepEqual(errors, [])
    } finally { await close() }
  })
}

test('it turns by itself, and with reduced motion it stands still but can be dragged', async () => {
  const { page, errors, close, picture } = await openGlobe({ speed: 2 })
  try {
    const before = await picture()
    await page.waitForTimeout(400)
    assert.notEqual(await picture(), before)
  } finally { await close() }
  assert.deepEqual(errors, [])

  const still = await openGlobe({ speed: 2 }, { reducedMotion: true })
  try {
    const before = await still.picture()
    await still.page.waitForTimeout(400)
    assert.equal(await still.picture(), before)
    assert.equal(await still.at(), COVERS[0])
    await still.press()
    await still.drag(-still.radius * globeOf(STILL).step, 0)
    await still.page.mouse.up()
    assert.equal(await still.at(), COVERS[1])
    assert.deepEqual(still.errors, [])
  } finally { await still.close() }
})
