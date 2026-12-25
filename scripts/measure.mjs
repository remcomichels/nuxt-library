// npm run measure -- <name> ['{"setting":1}'] — what does an item cost per frame?
//
// Adds up the browser's main thread and the GPU process. Script time alone is
// misleading: blurs and large canvases are paid for on the GPU. The same page
// without the item is measured too and subtracted: an empty page costs 0.5 to
// 2.5 ms by itself, more when the processor is saving power.
import { openItem } from './browser.mjs'

const LIMIT_MS = 3
const SECONDS = 2.5
const THREADS = ['CrRendererMain', 'CrGpuMain', 'VizCompositorThread']

/** Scrolls up and down once while recording. */
async function record(page) {
  const client = await page.context().browser().newBrowserCDPSession()
  const events = []
  client.on('Tracing.dataCollected', ({ value }) => { for (const event of value) events.push(event) })
  const done = new Promise(resolve => client.once('Tracing.tracingComplete', resolve))
  await client.send('Tracing.start', { traceConfig: { includedCategories: ['toplevel', 'disabled-by-default-toplevel', 'devtools.timeline', '__metadata'] } })
  const frames = await page.evaluate(seconds => new Promise((resolve) => {
    let count = 0
    const begin = performance.now()
    const from = scrollY
    requestAnimationFrame(function step(now) {
      count++
      const progress = (now - begin) / (seconds * 1000)
      scrollTo(0, from + Math.sin(Math.min(1, progress) * Math.PI) * innerHeight * 0.5)
      if (progress < 1) requestAnimationFrame(step)
      else resolve(count)
    })
  }), SECONDS)
  await client.send('Tracing.end')
  await done

  const names = new Map(events.filter(event => event.name === 'thread_name').map(event => [`${event.pid}:${event.tid}`, event.args.name]))
  const spans = new Map()
  for (const event of events) {
    const thread = `${event.pid}:${event.tid}`
    if (event.ph !== 'X' || !THREADS.includes(names.get(thread))) continue
    if (!spans.has(thread)) spans.set(thread, [])
    spans.get(thread).push([event.ts, event.ts + (event.dur ?? 0)])
  }
  // Events nest, so count covered time per thread instead of adding durations.
  let busy = 0
  for (const list of spans.values()) {
    let end = 0
    for (const [from, to] of list.sort((a, b) => a[0] - b[0])) {
      if (to <= end) continue
      busy += to - Math.max(from, end)
      end = to
    }
  }
  return { cost: busy / 1000 / frames, fps: frames / SECONDS }
}

export async function measure(name, settings) {
  const { page, errors, close } = await openItem(name, { settings })
  try {
    await page.evaluate(() => scrollTo(0, innerHeight * 0.6))
    await page.waitForTimeout(700)
    const { cost, fps } = await record(page)
    // Keep the height, so the empty page scrolls the same distance.
    await page.evaluate(() => {
      const main = document.querySelector('main')
      main.style.height = `${main.offsetHeight}px`
      window.remco.show(false)
    })
    await page.waitForTimeout(300)
    const empty = (await record(page)).cost
    return { cost: Math.max(0, cost - empty), empty, fps, errors }
  } finally {
    await close()
  }
}

if (import.meta.main) {
  const [name, settings] = process.argv.slice(2)
  const { cost, empty, fps, errors } = await measure(name, settings && JSON.parse(settings))
  console.log(`${name}: ${cost.toFixed(2)} ms per frame (limit ${LIMIT_MS}, empty page ${empty.toFixed(2)}), ${fps.toFixed(0)} fps`)
  for (const error of errors) console.log(`  page error: ${error}`)
  if (cost > LIMIT_MS || errors.length > 0) process.exitCode = 1
}
