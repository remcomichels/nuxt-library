import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addedTo, createHistory, tickLabels, timeSteps } from '../../library/live-line-chart/history.ts'
import { formatCompact } from '../../library/_shared/chart.ts'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const CHART = '.remco-live-line-chart'
/** Only the test decides what arrives: `value: undefined` keeps the demo's own numbers out. */
async function withChart(options, run) {
  const settings = { data: [10, 20, 30, 20], duration: 0, seconds: 60, smoothing: 1, ...options.settings }
  const item = await openItem('live-line-chart', { ...options, settings: undefined })
  try {
    await item.page.evaluate(async (settings) => {
      window.numbers = values => remco.set({ ...settings, value: undefined, ...values })
      window.y = () => document.querySelector('.pulse').parentElement.transform.baseVal[0].matrix.f
      window.tickY = value => document.querySelector(`.tick[data-value="${value}"]`).transform.baseVal[0].matrix.f
      window.frames = (count, read) => new Promise((resolve) => {
        const seen = []
        requestAnimationFrame(function next(t) {
          seen.push([t, read()])
          if (seen.length < count) requestAnimationFrame(next)
          else resolve(seen)
        })
      })
      document.querySelector('.plot').scrollIntoView({ block: 'center' })
      // Empty first, so the demo's own history is gone.
      numbers({ data: [] })
      await new Promise(resolve => setTimeout(resolve, 50))
      numbers({})
    }, settings)
    await item.page.waitForTimeout(500)
    await run(item.page)
    assert.doesNotMatch(await item.page.innerHTML('main'), /NaN|undefined|Infinity/)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

/** Everything that is drawn, without the classes Vue uses for fading. */
const picture = async page => (await page.innerHTML('.plot svg')).replace(/ class="[^"]*"/g, '')

test('finds what is new in a list', () => {
  assert.deepEqual(addedTo([1, 2, 3], [1, 2, 3, 4]), [4])
  assert.deepEqual(addedTo([1, 2, 3], [2, 3, 4, 5]), [4, 5])
  assert.deepEqual(addedTo([1, 2, 3], [1, 2, 3]), [])
  assert.deepEqual(addedTo([1], [2]), [2])
  assert.equal(addedTo([1, 2, 3], [7, 8, 9]), null)
  assert.equal(addedTo([], [7, 8]), null)
})
test('what is drawn once never changes, whatever arrives', () => {
  const history = createHistory()
  history.start([5, 9, 4], 1000, 0)
  history.settle(0)
  const drawn = new Map()
  let next = 300
  for (let clock = 0; clock < 20_000; clock += 100) {
    if (clock >= next) {
      history.add([Math.sin(clock) * 50], clock, 1000, 1000, 60_000, clock, 'smooth')
      next = clock + 100 + Math.abs(Math.sin(clock * 7)) * 2500
    }
    history.settle(clock)
    drawn.set(clock, history.at(clock, 'smooth'))
    for (const [time, height] of drawn) assert.ok(Math.abs(history.at(time, 'smooth') - height) < 1e-6, `${time} at ${clock}`)
  }
})
test('the list stays short, also when nobody looks', () => {
  for (const glide of [0, 1000]) {
    const history = createHistory()
    history.start([1], 1000, 0)
    history.settle(0)
    for (let now = 0; now < 600_000; now += 10) {
      history.add([now % 70], now, glide, glide, 60_000, 0, 'smooth')
      if (now % 1000 === 0) history.prune(0, now, 60_000)
    }
    assert.ok(history.size < 1500, `${history.size}`)
    // Ten minutes later the line goes on from the same height.
    const before = history.at(0, 'smooth')
    const clock = history.skip(0, 600_000, 60_000)
    assert.equal(clock, 540_000)
    assert.ok(Math.abs(history.at(clock, 'smooth') - before) < 1e-6)
  }
})
test('the list also stays short when a lot arrives while it moves', () => {
  const history = createHistory()
  for (let now = 0; now < 200_000; now += 4) {
    if (now % 16 === 0) history.settle(now)
    history.add([now % 70], now, 1000, 1000, 60_000, now, 'smooth')
    history.prune(now, now, 60_000)
  }
  assert.ok(history.size < 1500, `${history.size}`)
})
test('labels stay different when zoomed in', () => {
  assert.deepEqual(tickLabels([0, 20, 40], formatCompact), ['0', '20', '40'])
  assert.deepEqual(tickLabels([10000, 20000], formatCompact), ['10K', '20K'])
  assert.deepEqual(tickLabels([48202, 48204, 48206], formatCompact), ['48,202', '48,204', '48,206'])
  assert.deepEqual(tickLabels([-20000, -10000, 0], formatCompact), ['−20K', '−10K', '0'])
  assert.deepEqual(tickLabels([1.084, 1.085], formatCompact), ['1.084', '1.085'])
  assert.deepEqual(timeSteps(60, 4), [0, 15, 30, 45, 60])
})
test('the server HTML holds the line, the number and the table', async () => {
  const html = await renderOnServer('live-line-chart')
  assert.match(html, /<path[^>]+d="M[^"]+C/)
  assert.match(html, /class="value"[^>]*>18\.2 kn</)
  assert.match(html, /<td[^>]*>20\.1 kn<\/td>/)
  assert.match(html, /aria-pressed="false"/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})
test('moves evenly while numbers arrive irregularly, and gets to the new value', () => withChart({ settings: { seconds: 10 } }, async (page) => {
  const seen = await page.evaluate(async () => {
    const data = [10, 20, 30, 20]
    const timers = [100, 180, 700, 750, 1300].map((at, i) => setTimeout(() => { data.push(15 + i * 3); numbers({ data: [...data] }) }, at))
    const result = await frames(100, () => document.querySelector('path.line').getCTM().e)
    timers.forEach(clearTimeout)
    return result
  })
  // The path may be rebuilt from another point in time, so compare speeds and skip that one frame.
  const speeds = seen.slice(1).map(([t, x], i) => (x - seen[i][1]) / (t - seen[i][0])).filter(speed => speed < 0)
  const middle = [...speeds].sort((a, b) => a - b)[Math.floor(speeds.length / 2)]
  assert.ok(speeds.length > 90)
  for (const speed of speeds) assert.ok(Math.abs(speed - middle) < Math.abs(middle) * 0.05, `${speed} next to ${middle}`)
  await page.waitForTimeout(1800)
  assert.ok(await page.evaluate(() => Math.abs(y() - (tickY(20) + (27 - 20) / 10 * (tickY(30) - tickY(20)))) < 1.5))
  assert.equal(await page.textContent('.value'), '27.0 kn')
}))
test('the scale glides to a much larger value', () => withChart({}, async (page) => {
  const seen = await page.evaluate(async () => {
    numbers({ data: [10, 20, 30, 20, 400] })
    return (await frames(110, y)).map(([, height]) => height)
  })
  const largest = Math.max(...seen.slice(1).map((height, i) => Math.abs(height - seen[i])))
  assert.ok(largest < 25, `${largest}px in one frame`)
  assert.match(await page.textContent('.remco-chart'), /400/)
}))
test('the pause button works with the keyboard, and the line catches up without a jump', () => withChart({ settings: { seconds: 2 } }, async (page) => {
  await page.focus('.pause')
  await page.keyboard.press('Space')
  assert.equal(await page.getAttribute('.pause', 'aria-pressed'), 'true')
  await page.waitForTimeout(300) // labels that were fading out are gone then
  const before = await picture(page)
  await page.evaluate(() => numbers({ data: [10, 20, 30, 20, 28] }))
  await page.waitForTimeout(700)
  assert.ok(await picture(page) === before, 'it moved')
  assert.equal(await page.textContent('.value'), '20.0 kn')
  // Longer than fits in view.
  await page.waitForTimeout(2000)
  await page.evaluate(() => numbers({ data: [10, 20, 30, 20, 28, 12] }))
  const heights = page.evaluate(async () => (await frames(110, y)).map(([, height]) => height))
  await page.keyboard.press('Space')
  const seen = await heights
  const largest = Math.max(...seen.slice(1).map((height, i) => Math.abs(height - seen[i])))
  assert.ok(largest < 45, `${largest}px in one frame`)
  assert.equal(await page.textContent('.value'), '12.0 kn')
  assert.ok(await page.evaluate(() => Math.abs(y() - tickY(10)) < Math.abs(tickY(20) - tickY(10)) / 2))
}))
test('waits while you point at it, and says which value it is', () => withChart({}, async (page) => {
  await page.focus('.plot')
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  assert.match(await page.textContent('.tip'), /−\ds.*30\.0 kn/s)
  assert.match(await page.textContent('[aria-live]'), /30\.0 kn/)
  await page.waitForTimeout(800) // the marker glides to the point
  const still = await picture(page)
  await page.waitForTimeout(400)
  assert.ok(await picture(page) === still, 'it moved')
  // On the line itself, and not somewhere near it.
  assert.ok(await page.evaluate(() => Math.abs(Number(document.querySelector('.hover .dot').getAttribute('cy')) - tickY(30)) < 0.5))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  assert.ok(await picture(page) !== still, 'it stands still')
}))
test('new numbers are not read aloud by themselves', () => withChart({}, async (page) => {
  await page.evaluate(() => numbers({ data: [10, 20, 30, 20, 25] }))
  await page.waitForTimeout(400)
  assert.equal(await page.textContent('[aria-live]'), '')
  assert.equal(await page.locator(`.value[aria-live], ${CHART} [role=status]`).count(), 0)
}))
test('stops below the screen and is right at once when it comes back', () => withChart({}, async (page) => {
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(300)
  const before = await picture(page)
  await page.evaluate(() => numbers({ data: [10, 20, 30, 20, 11] }))
  await page.waitForTimeout(1500)
  assert.ok(await picture(page) === before, 'it moved')
  await page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(200)
  assert.equal(await page.textContent('.value'), '11.0 kn')
  assert.ok(await page.evaluate(() => y() > tickY(20)))
}))
test('odd numbers: nothing, one, zeros, negative, missing, huge, another list', () => withChart({ settings: { data: [] } }, async (page) => {
  const inside = () => page.evaluate(() => {
    const dot = document.querySelector('.pulse').parentElement
    return dot.getAttribute('visibility') === 'visible' && y() >= 11 && y() <= 247
  })
  assert.equal(await page.textContent('.value'), '–')
  for (const [data, number] of [
    [[42], '42.0 kn'], [[0, 0, 0], '0.0 kn'], [[-5, -80, -20], '-20.0 kn'],
    [[3e12, 4.5e12], '4500000000000.0 kn'], [Array.from({ length: 900 }, (_, i) => i % 40), '19.0 kn'],
  ]) {
    await page.evaluate(values => numbers({ data: values }), data)
    await page.waitForTimeout(250)
    assert.equal(await page.textContent('.value'), number)
    assert.ok(await inside(), number)
    assert.doesNotMatch(await page.innerHTML(CHART), /NaN|undefined|Infinity/)
  }
  // A missing value ends the line; the next one starts a new piece.
  await page.evaluate(() => numbers({ data: [1, 2, 3, null, 5, 6] }))
  await page.waitForTimeout(250)
  assert.equal((await page.getAttribute('path.line', 'd')).match(/M/g).length, 2)
  await page.evaluate(() => numbers({ data: [] }))
  await page.waitForTimeout(250)
  assert.equal(await page.textContent('.value'), '–')
}))
test('fits on a phone, also with a long number', () => withChart({ width: 320, height: 700, touch: true, settings: { data: [1234567890, 1234567990] } }, async (page) => {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  const [value, button] = await Promise.all(['.value', '.pause'].map(selector => page.evaluate((s) => {
    const range = document.createRange()
    range.selectNodeContents(document.querySelector(s))
    return range.getBoundingClientRect().toJSON()
  }, selector)))
  assert.ok(value.right <= button.left, `${value.right} ${button.left}`)
}))
test('with reduced motion it changes in steps', () => withChart({ reducedMotion: true, settings: { seconds: 10 } }, async (page) => {
  const seen = await page.evaluate(() => frames(130, () => document.querySelector('path.line').parentElement.innerHTML))
  const changes = seen.slice(1).filter(([, html], i) => html !== seen[i][1]).length
  assert.ok(changes >= 1 && changes <= 3, `${changes} changes`)
  await page.click('.pause')
  const still = await picture(page)
  await page.waitForTimeout(1300)
  assert.ok(await picture(page) === still, 'it moved')
}))
test('leaves nothing behind', () => withChart({}, async (page) => {
  await page.evaluate(() => { numbers({ data: [10, 20, 30, 20, 25] }); remco.show(false) })
  await page.waitForTimeout(500)
  assert.equal(await page.locator(CHART).count(), 0)
}))
