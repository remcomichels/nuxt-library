import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// Websites import '../_shared/world' without .ts, which Node itself doesn't understand.
registerHooks({ resolve: (specifier, context, next) => next(specifier.endsWith('/world') ? `${specifier}.ts` : specifier, context) })
const { cameraOf, HALF_HEIGHT, HALF_WIDTH, landAt, LANDS, onMap, pathPen, placeAt, pointAt, projectWorld, ratioOf, traceBorders, traceGraticule, traceLand, traceSea } = await import('../../library/globe-chart/geo.ts')
const { limitsOf, stepOf } = await import('../../library/globe-chart/steps.ts')

const NAME = 'globe-chart'
const VIEW = { width: 400, height: 400, lng: 0, lat: 0, tilt: 0, unfold: 0, zoom: 1, panX: 0, panY: 0, fill: 1 }
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)
const landOf = code => LANDS.find(land => land.code === code)

/** A pen that remembers its outlines, and refuses numbers that aren't. */
function recorder() {
  const rings = []
  const add = (x, y) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y))
    rings.at(-1).push([x, y])
  }
  return { rings, moveTo: (x, y) => { rings.push([]); add(x, y) }, lineTo: add, closePath: () => {} }
}
const areaOf = ring => Math.abs(ring.reduce((sum, [x, y], i) => sum + ring.at(i - 1)[0] * y - x * ring.at(i - 1)[1], 0) / 2)

test('the globe is seen from far away', () => {
  const camera = cameraOf(VIEW)
  const at = (lng, lat) => pointAt(camera, [lng, lat])
  near(at(0, 0).x, 200)
  near(at(0, 0).front, 1)
  near(at(90, 0).x, 400)
  near(at(0, 90).y, 0)
  near(at(30, 0).x, 300)
  near(at(0, -30).y, 300)
  assert.ok(at(120, 0).front < 0)
  // Japan in the middle, and an axis that leans to the right.
  const japan = cameraOf({ ...VIEW, lng: 138, lat: 36, tilt: 23 })
  near(pointAt(japan, [138, 36]).x, 200)
  near(pointAt(japan, [138, 36]).y, 200)
  assert.ok(pointAt(japan, [138, 80]).x > 210)
  near(pointAt(cameraOf({ ...VIEW, tilt: 180 }), [0, 90]).y, 400)
})

test('every point in the picture leads back to its place', () => {
  for (const view of [{ lng: 200, lat: -40, tilt: 15 }, { unfold: 1, width: 900 }, { unfold: 1, zoom: 3, panX: 1, panY: -0.4 }, { lng: -70, lat: 60, zoom: 4 }]) {
    const camera = cameraOf({ ...VIEW, ...view })
    let found = 0
    for (let lng = -175; lng < 180; lng += 25) {
      for (let lat = -80; lat <= 80; lat += 20) {
        const { x, y, front } = pointAt(camera, [lng, lat])
        if (front < 0.05) continue
        const place = placeAt(camera, x, y)
        near(((place[0] - lng) % 360 + 540) % 360 - 180, 0)
        near(place[1], lat)
        found++
      }
    }
    assert.ok(found > 40)
  }
  assert.equal(placeAt(cameraOf(VIEW), 5, 5), null)
  assert.equal(placeAt(cameraOf({ ...VIEW, unfold: 1, width: 900 }), 2, 2), null)
  assert.equal(placeAt(cameraOf({ ...VIEW, unfold: 0.4 }), 200, 200), null)
})

test('no shape ever sticks out of the globe, from any side', () => {
  for (let lng = -180; lng < 180; lng += 17) {
    for (const lat of [-80, -35, 0, 20, 65]) {
      const camera = cameraOf({ ...VIEW, lng, lat, tilt: lng / 4 })
      projectWorld(camera)
      const pen = recorder()
      for (const land of LANDS) traceLand(pen, land, camera)
      traceBorders(pen, camera)
      traceGraticule(pen, camera)
      for (const ring of pen.rings) {
        ring.forEach(([x, y], i) => {
          assert.ok(Math.hypot(x - 200, y - 200) < 200.01)
          // Along the edge there are enough points to stay round.
          if (i > 0) assert.ok(Math.hypot(x - ring[i - 1][0], y - ring[i - 1][1]) < 60, 'a jump across the globe')
        })
      }
    }
  }
})

test('a country that goes behind the edge gets smaller step by step, and is then gone', () => {
  const sizes = (code, lat) => Array.from({ length: 181 }, (_, i) => {
    const camera = cameraOf({ ...VIEW, lng: landOf(code).middle[0] + i, lat })
    projectWorld(camera)
    const pen = recorder()
    traceLand(pen, landOf(code), camera)
    return pen.rings.reduce((sum, ring) => sum + areaOf(ring), 0)
  })
  for (const [code, lat] of [['RUS', 0], ['BRA', 0], ['AUS', -20], ['CHN', 50], ['CAN', -10]]) {
    const all = sizes(code, lat)
    const largest = Math.max(...all)
    all.forEach((size, i) => { if (i > 0) assert.ok(Math.abs(size - all[i - 1]) < largest * 0.045, `${code} jumps at ${i}: ${all[i - 1]} to ${size}`) })
    if (code !== 'RUS' && code !== 'CAN' && code !== 'CHN') assert.equal(all[180], 0)
  }
})

test('the flat map holds every country, at its true size', () => {
  const camera = cameraOf({ ...VIEW, width: 1000, height: 1000 / ratioOf(1), unfold: 1, lng: 120, lat: 40, tilt: 20 })
  projectWorld(camera)
  const area = (code) => {
    const pen = recorder()
    traceLand(pen, landOf(code), camera)
    return pen.rings.reduce((sum, ring) => sum + areaOf(ring), 0)
  }
  // Real areas in millions of km²: Brazil 8.5, Australia 7.7, Greenland 2.17.
  near(area('BRA') / area('AUS'), 1.106, 0.05)
  near(area('AUS') / area('GRL'), 3.55, 0.18)
  near(ratioOf(1), HALF_WIDTH / HALF_HEIGHT, 0.001)
  for (const land of LANDS) {
    const pen = recorder()
    traceLand(pen, land, camera)
    for (const [x, y] of pen.rings.flat()) assert.ok(x >= 0 && x <= 1000 && y >= 0 && y <= 1000 / ratioOf(1), land.code)
  }
})

test('unfolding is smooth: nothing in front jumps, and all of it stays in the picture', () => {
  const places = [[5, 52], [-60, -10], [135, -25], [100, 60], [-100, 40], [20, -30]]
  let before
  for (let i = 0; i <= 400; i++) {
    const camera = cameraOf({ ...VIEW, width: 800, unfold: i / 400, lng: -120, lat: 40, tilt: 12 })
    projectWorld(camera)
    const pen = recorder()
    for (const land of LANDS) traceLand(pen, land, camera)
    traceSea(pen, camera)
    traceGraticule(pen, camera)
    for (const [x, y] of pen.rings.flat()) assert.ok(x > -4 && x < 804 && y > -4 && y < 404, `${i}: ${x} ${y}`)
    const now = places.map(place => pointAt(camera, place))
    if (before) now.forEach((point, j) => { if (point.front > 0 && before[j].front > 0) assert.ok(Math.hypot(point.x - before[j].x, point.y - before[j].y) < 9, `${i}: ${places[j]}`) })
    before = now
  }
})

test('the sea is a whole disc on the globe, also right after it opens', () => {
  const crossings = (rings, x, y) => rings.reduce((sum, ring) => sum + ring.filter(([ax, ay], i) => {
    const [bx, by] = ring.at(i - 1)
    return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax
  }).length, 0)
  for (const unfold of [0, 0.01, 0.1, 0.25, 0.4, 0.5, 0.6, 1]) {
    for (const lng of [-160, -60, 11, 100, 190]) {
      const camera = cameraOf({ ...VIEW, unfold, lng, lat: 30, tilt: 10 })
      const pen = recorder()
      traceSea(pen, camera)
      // The land in front is always on it.
      for (const { code, middle } of LANDS) {
        const { x, y, front } = pointAt(camera, middle)
        if (front > 0.05) assert.equal(crossings(pen.rings, x, y) % 2, 1, `${code} ${unfold} ${lng}`)
      }
    }
  }
})

test('every country can be pointed at', () => {
  for (const land of LANDS) assert.equal(LANDS[landAt(land.middle, 1)].code, land.code)
  assert.equal(LANDS[landAt([28.2, -29.5])].code, 'LSO')
  assert.equal(LANDS[landAt([179.5, 67])].code, 'RUS')
  assert.equal(LANDS[landAt([-175, 66.5])].code, 'RUS')
  assert.equal(landAt([-30, 0], 2), null)
  // Just beside the coast.
  assert.equal(landAt([4, 52.4]), null)
  assert.equal(LANDS[landAt([4, 52.4], 1)].code, 'NLD')
  const [x, y] = onMap([MIDDLE_OF_MAP, 0])
  near(x, 0)
  near(y, 0)
})
const MIDDLE_OF_MAP = 11

test('the path of an SVG is short and complete', () => {
  const pen = pathPen()
  pen.moveTo(10, 10)
  pen.lineTo(20.04, 10)
  pen.lineTo(20, 20)
  pen.closePath()
  pen.moveTo(30, 30)
  pen.lineTo(40, 30)
  pen.closePath()
  // Smaller than a pixel: nobody would see it.
  pen.moveTo(50, 50)
  pen.lineTo(50.3, 50)
  pen.closePath()
  assert.equal(pen.d(), 'm10,10l10,0 0,10zm20,20l10,0z')
})

test('values are divided over round steps', () => {
  assert.deepEqual(limitsOf([0, 19, 100], 5, 'even'), [0, 20, 40, 60, 80, 100])
  assert.deepEqual(limitsOf([], 5, 'even'), [])
  for (const values of [[0], [5], [-5, -5], [-80, 40], [3e15, 1], [0.0001, 0.0004]]) {
    for (const split of ['even', 'count']) {
      const limits = limitsOf(values, 5, split)
      assert.ok(limits.length > 2 && limits.every((limit, i) => Number.isFinite(limit) && (i === 0 || limit > limits[i - 1])))
      for (const value of values) assert.ok(stepOf(limits, value) >= 0 && stepOf(limits, value) < limits.length - 1)
    }
  }
})

test('the server HTML holds a picture of the globe, its scale and its numbers', async () => {
  const html = await renderOnServer(NAME)
  assert.ok(html.length < 90_000, `${html.length}`)
  assert.ok(html.match(/class="land" d="m[^"]+"/g).length > 3)
  assert.match(html, /<th[^>]*>Netherlands<\/th>(?:<!--.*?-->)*<td[^>]*>97<\/td>/)
  assert.match(html, /Lightship Petrel/)
  assert.match(html, /No data/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

const DATA = [{ country: 'BRA', value: 50 }, { country: 'AUS', value: 100 }, { country: 'NLD', value: 0, label: 'Nederland' }]
const QUIET = { duration: 0, spin: 0, places: [], data: DATA }
let item
before(async () => {
  item = await openItem(NAME, { width: 720, settings: { ...QUIET, center: 'BRA' } })
  await item.page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
})
after(() => item?.close())
/** A new chart with these settings. */
const show = async (settings) => {
  const { page } = item
  await page.mouse.move(2, 2)
  await page.evaluate(() => remco.show(false))
  await page.evaluate(value => remco.set(value), { ...QUIET, ...settings })
  await page.evaluate(() => remco.show(true))
  await page.waitForTimeout(150)
}
const canvasBox = page => page.locator('.remco-globe-chart canvas').boundingBox()
/** Without Chrome's advice about reading pixels often: only these tests do that. */
const problems = errors => errors.filter(error => !error.includes('willReadFrequently'))
const picture = page => page.evaluate(() => document.querySelector('.remco-globe-chart canvas').toDataURL())
/** The tooltip at a place in the picture, as a part of its width and height. */
const over = async (x = 0.5, y = 0.5) => {
  const { page } = item
  const box = await canvasBox(page)
  await page.mouse.move(box.x + box.width * x, box.y + box.height * y - 1)
  await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
  await page.waitForTimeout(250)
  return await page.locator('.tip').count() ? page.locator('.tip').last().textContent() : null
}

test('the tooltip shows the country under the mouse', async () => {
  await show({ center: 'BRA' })
  assert.match(await over(), /Brazil.*50/s)
  assert.equal(await over(0.02, 0.02), null)
  await show({ center: 'MNG' })
  assert.match(await over(), /Mongolia.*No data/s)
  await show({ center: 'MNG', places: [{ name: 'Camp', at: LANDS.find(land => land.code === 'MNG').middle, value: 7 }] })
  assert.match(await over(), /Camp.*7/s)
  // Another center turns the globe.
  await item.page.mouse.move(2, 2)
  await item.page.evaluate(value => remco.set(value), { ...QUIET, center: [134, -25] })
  await item.page.waitForTimeout(1800)
  assert.match(await over(), /Australia.*100/s)
  assert.deepEqual(problems(item.errors), [])
})

test('the arrow keys go from high to low, and the globe turns along', async () => {
  await show({ center: 'BRA' })
  const { page } = item
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('[aria-live]'), /Australia, 100/)
  await page.waitForTimeout(1800)
  assert.match(await over(), /Australia/)
  await page.focus('.plot')
  await page.keyboard.press('End')
  assert.match(await page.textContent('[aria-live]'), /Nederland, 0/)
  await page.keyboard.press('Escape')
  await page.evaluate(() => document.activeElement.blur())
})

test('dragging turns the globe, with a little momentum', async () => {
  await show({ center: 'BRA', tilt: 0 })
  const { page } = item
  const box = await canvasBox(page)
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  // The middle of Brazil goes along with the mouse.
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 8, y)
  await page.waitForTimeout(150)
  assert.equal(await page.locator('.tip').count(), 0)
  await page.mouse.up()
  await page.waitForTimeout(100)
  assert.match(await over(0.5 + 80 / box.width), /Brazil/)
  // A throw goes on after the hand lets go.
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 5; i++) {
    await page.mouse.move(x + i * 15, y)
    await page.waitForTimeout(16)
  }
  await page.mouse.up()
  const thrown = await picture(page)
  await page.waitForTimeout(200)
  assert.notEqual(await picture(page), thrown)
  await page.waitForTimeout(3500)
  const still = await picture(page)
  await page.waitForTimeout(200)
  assert.equal(await picture(page), still)
})

test('it turns by itself, but not while you point at it', async () => {
  await show({ spin: 20 })
  const { page } = item
  await page.waitForTimeout(500)
  const first = await picture(page)
  await page.waitForTimeout(200)
  assert.notEqual(await picture(page), first)
  await over(0.02, 0.02)
  await page.waitForTimeout(3500)
  const still = await picture(page)
  await page.waitForTimeout(300)
  assert.equal(await picture(page), still)
  await page.mouse.move(2, 2)
  await page.waitForTimeout(500)
  assert.notEqual(await picture(page), still)
})

test('the globe unfolds into a map and back', async () => {
  await show({ center: 'AUS' })
  const { page } = item
  await page.click('text=Map')
  await page.waitForTimeout(2300)
  const box = await canvasBox(page)
  const at = pointAt(cameraOf({ ...VIEW, width: box.width, height: box.height, unfold: 1, fill: 0.92 }), landOf('BRA').middle)
  assert.match(await over(at.x / box.width, at.y / box.height), /Brazil.*50/s)
  await page.click('text=Globe')
  await page.waitForTimeout(2300)
  assert.match(await over(), /Australia/)
  assert.deepEqual(problems(item.errors), [])
})

test('zooming never takes over the scroll wheel of the page', async () => {
  await show({ center: 'BRA', zoom: true })
  const { page } = item
  await over()
  const out = page.locator('[aria-label="Zoom out"]')
  const from = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 40)
  await page.waitForTimeout(300)
  const scrolled = await page.evaluate(() => scrollY)
  assert.ok(scrolled > from)
  assert.ok(await out.isDisabled())
  await over()
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -60)
  await page.keyboard.up('Control')
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => scrollY), scrolled)
  assert.ok(await out.isEnabled())
  while (await out.isEnabled()) await out.click()
  await page.locator('[aria-label="Zoom in"]').click()
  assert.ok(await out.isEnabled())
  await show({ zoom: false })
  assert.equal(await out.count(), 0)
})

test('pointing at the scale dims the other countries', async () => {
  await show({ center: 'BRA' })
  const { page } = item
  const middle = () => page.evaluate(() => {
    const canvas = document.querySelector('.remco-globe-chart canvas')
    return canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3]
  })
  const before = await middle()
  await page.locator('.step').last().hover()
  await page.waitForTimeout(900)
  assert.ok(await middle() < before / 2, `${await middle()} ${before}`)
  await page.mouse.move(2, 2)
  await page.waitForTimeout(900)
  assert.equal(await middle(), before)
})

test('the colours follow the page, also when that becomes light', async () => {
  await show({ center: 'BRA' })
  const { page } = item
  const color = () => page.evaluate(() => {
    const canvas = document.querySelector('.remco-globe-chart canvas')
    return [...canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data].slice(0, 3).join()
  })
  const dark = await color()
  await page.evaluate(() => document.documentElement.style.setProperty('--remco-chart-1', 'red'))
  await page.evaluate(() => document.querySelector('.bottles').style.setProperty('--remco-chart-1', 'red'))
  await page.waitForTimeout(1500)
  assert.notEqual(await color(), dark)
})

test('strange data never breaks the globe', async () => {
  const cases = [[], [['NLD', null]], [['NLD', 5]], [['NLD', 0], ['BEL', 0]], [['NLD', -80], ['BEL', 40]], [['NLD', 3e15], ['BEL', 1]], [['XXX', 5], ['nld', 3]]]
  for (const view of ['globe', 'map']) {
    for (const rows of cases) {
      await item.page.evaluate(value => remco.set(value), { ...QUIET, view, center: 'NLD', places: rows.map(([name, value], i) => ({ name, value, at: i ? [500, 100] : [null, 3] })), data: rows.map(([country, value]) => ({ country, value })) })
      await item.page.waitForTimeout(60)
      assert.doesNotMatch(await item.page.innerHTML('main'), /NaN|undefined|Infinity/)
    }
  }
  await item.page.evaluate(value => remco.set(value), { ...QUIET, data: [{ country: 'SGP', value: 9, label: 'Singapore' }, { country: 'NLD', value: 3 }] })
  await item.page.waitForTimeout(60)
  assert.match(await item.page.textContent('table'), /Netherlands3.*Singapore9/)
  assert.deepEqual(problems(item.errors), [])
})

test('everything fits on a small phone, and the map has no empty space around it', async () => {
  const { page } = item
  await page.setViewportSize({ width: 320, height: 700 })
  await show({ view: 'map', steps: 6, data: [{ country: 'NLD', value: 120_000 }, { country: 'USA', value: 990_000 }] })
  const map = await canvasBox(page)
  assert.ok(Math.abs(map.width / map.height - ratioOf(1)) < 0.03)
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.scale text')].map((text) => { const { left, right } = text.getBoundingClientRect(); return [left, right] }))
  boxes.forEach(([left, right], i) => assert.ok(left >= -0.5 && right <= 320.5 && (i === 0 || left > boxes[i - 1][1]), JSON.stringify(boxes)))
  await show({})
  const globe = await canvasBox(page)
  assert.ok(Math.abs(globe.width - globe.height) < 1)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 320)
  assert.deepEqual(problems(item.errors), [])
})

test('on a touch screen, sideways turns the globe and up scrolls the page', async () => {
  const { page, errors, close } = await openItem(NAME, { width: 390, height: 800, touch: true, settings: { ...QUIET, center: 'BRA' } })
  try {
    await page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(200)
    const client = await page.context().newCDPSession(page)
    const swipe = async (dx, dy) => {
      const box = await canvasBox(page)
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      const send = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
      await send('touchStart', [{ x, y }])
      for (let i = 1; i <= 10; i++) {
        await send('touchMove', [{ x: x + dx * i / 10, y: y + dy * i / 10 }])
        await page.waitForTimeout(16)
      }
      await send('touchEnd', [])
      await page.waitForTimeout(300)
    }
    const [top, before] = [await page.evaluate(() => scrollY), await picture(page)]
    await swipe(90, 0)
    assert.equal(await page.evaluate(() => scrollY), top)
    assert.notEqual(await picture(page), before)
    await page.waitForTimeout(3000)
    await swipe(0, -150)
    assert.ok(await page.evaluate(() => scrollY) > top + 50)
    assert.deepEqual(problems(errors), [])
  } finally {
    await close()
  }
})

test('the entrance starts empty; off-screen nothing is drawn; unmounting halfway is clean', async () => {
  const { page, errors, close } = await openItem(NAME, { settings: { duration: 3, spin: 20 } })
  try {
    const filled = () => page.evaluate(() => {
      const canvas = document.querySelector('.remco-globe-chart canvas')
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0)
    })
    assert.equal(await filled(), false)
    await page.evaluate(() => {
      const { clearRect } = CanvasRenderingContext2D.prototype
      window.drawn = 0
      CanvasRenderingContext2D.prototype.clearRect = function (...args) { window.drawn++; return clearRect.apply(this, args) }
      document.querySelector('main').scrollIntoView({ block: 'center' })
    })
    await page.waitForTimeout(900)
    assert.equal(await filled(), true)
    await page.waitForTimeout(3000)
    await page.evaluate(() => scrollTo(0, 0))
    await page.evaluate(() => { document.querySelector('#app > div').style.height = '400vh' })
    await page.waitForTimeout(300)
    const count = await page.evaluate(() => window.drawn)
    assert.ok(count > 50)
    await page.waitForTimeout(400)
    assert.equal(await page.evaluate(() => window.drawn), count)
    await page.evaluate(() => remco.set({ duration: 2 }))
    await page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(500)
    await page.evaluate(() => remco.show(false))
    await page.waitForTimeout(200)
    assert.deepEqual(problems(errors), [])
  } finally {
    await close()
  }
})

test('with reduced motion the globe is simply there, and stands still', async () => {
  const { page, errors, close } = await openItem(NAME, { reducedMotion: true })
  try {
    await page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(200)
    const still = await picture(page)
    await page.waitForTimeout(400)
    assert.equal(await picture(page), still)
    await page.click('text=Map')
    await page.waitForTimeout(150)
    const map = await picture(page)
    assert.notEqual(map, still)
    await page.waitForTimeout(300)
    assert.equal(await picture(page), map)
    assert.deepEqual(problems(errors), [])
  } finally {
    await close()
  }
})

test('the browser takes over the server HTML without differences', async () => {
  const { errors, close } = await openItem(NAME, { hydrate: true })
  try {
    assert.deepEqual(problems(errors), [])
  } finally {
    await close()
  }
})

test('a slow globe only draws again once you can see that it moved', async () => {
  const { page, close } = await openItem(NAME, { settings: { duration: 0 } })
  try {
    // It only turns while it is on the screen.
    await page.locator('canvas').scrollIntoViewIfNeeded()
    const share = async (spin) => {
      await page.evaluate(settings => window.remco.set(settings), { duration: 0, spin })
      await page.waitForTimeout(2500)
      return page.evaluate(() => new Promise((resolve) => {
        const context = document.querySelector('.remco-globe-chart canvas').getContext('2d')
        let [frames, draws] = [0, 0]
        context.clearRect = (...box) => {
          draws++
          CanvasRenderingContext2D.prototype.clearRect.apply(context, box)
        }
        requestAnimationFrame(function step() {
          if (++frames < 90) return requestAnimationFrame(step)
          delete context.clearRect
          resolve(draws / frames)
        })
      }))
    }
    const slow = await share(4)
    assert.ok(slow > 0.2 && slow < 0.7, `slow: ${slow}`)
    const fast = await share(40)
    assert.ok(fast > 0.9, `fast: ${fast}`)
  } finally {
    await close()
  }
})
