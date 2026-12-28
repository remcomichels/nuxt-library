// The maths of candles. No Vue and no browser, so it also runs on the server.

export interface Candle {
  /** The first and last row it stands for. The same, unless rows are joined. */
  from: number
  to: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

const numberOr = (value: unknown, other: number): number => typeof value === 'number' && Number.isFinite(value) ? value : other

/** One row as a candle. Without an open or close there is no candle: its prices are NaN. */
export function toCandle(row: Record<string, unknown>, index: number): Candle {
  const open = numberOr(row.open, Number.NaN)
  const close = numberOr(row.close, Number.NaN)
  const known = Number.isFinite(open + close)
  const volume = numberOr(row.volume, Number.NaN)
  return {
    from: index, to: index, volume: Math.max(0, volume),
    open: known ? open : Number.NaN, close: known ? close : Number.NaN,
    // A high below the close can't be right, so the body always counts too.
    high: Math.max(open, close, numberOr(row.high, open)), low: Math.min(open, close, numberOr(row.low, open)),
  }
}

/** Joins every `size` candles: first open, highest high, lowest low, last close, all volume. */
export function joinCandles(candles: Candle[], size: number): Candle[] {
  if (size <= 1) return candles
  return Array.from({ length: Math.ceil(candles.length / size) }, (_, i) => {
    const part = candles.slice(i * size, (i + 1) * size)
    const known = part.filter(candle => Number.isFinite(candle.open))
    const volumes = part.map(candle => candle.volume).filter(Number.isFinite)
    return {
      from: part[0]!.from, to: part.at(-1)!.to,
      open: known[0]?.open ?? Number.NaN, close: known.at(-1)?.close ?? Number.NaN,
      high: known.length > 0 ? Math.max(...known.map(candle => candle.high)) : Number.NaN,
      low: known.length > 0 ? Math.min(...known.map(candle => candle.low)) : Number.NaN,
      volume: volumes.length > 0 ? volumes.reduce((sum, volume) => sum + volume, 0) : Number.NaN,
    }
  })
}

/**
 * The candle while its period is still going on, at `t` from 0 to 1. The price
 * leaves the open, touches one end, then the other, and stops at the close.
 */
export function replay({ open, high, low, close }: Pick<Candle, 'open' | 'high' | 'low' | 'close'>, t: number): { open: number, high: number, low: number, close: number } {
  if (t >= 1) return { open, high, low, close }
  const stops = close >= open ? [low, high, close] : [high, low, close]
  let left = t * stops.reduce((sum, stop, i) => sum + Math.abs(stop - (stops[i - 1] ?? open)), 0)
  const now = { open, high: open, low: open, close: open }
  for (const stop of stops) {
    const distance = Math.abs(stop - now.close)
    now.close = distance <= left ? stop : now.close + Math.sign(stop - now.close) * left
    now.high = Math.max(now.high, now.close)
    now.low = Math.min(now.low, now.close)
    left -= distance
    if (left <= 0) break
  }
  return now
}

/** How many decimals these prices are written with: none, or at least two. */
export function decimalsOf(prices: number[], step: number): number {
  const most = Math.min(10, Math.max(2, 1 - Math.floor(Math.log10(step))))
  let digits = 0
  for (const price of prices) while (digits < most && Number(price.toFixed(digits)) !== price) digits++
  return digits === 1 ? 2 : digits
}

/** Labels for the price axis that are never the same: 10,250 and 10,300, not 10.3K twice. */
export function priceLabels(ticks: number[]): string[] {
  const large = Math.max(...ticks.map(Math.abs)) >= 1_000_000
  // The number in front of the K, M, B or T.
  const written = ticks.map(tick => large && tick !== 0 ? tick / 1000 ** Math.min(4, Math.max(0, Math.floor(Math.log10(Math.abs(tick)) / 3 + 1e-9))) : tick)
  let labels: string[] = []
  for (let digits = 0; digits <= 10; digits++) {
    const format = new Intl.NumberFormat('en-US', { notation: large ? 'compact' : 'standard', minimumFractionDigits: large ? 0 : digits, maximumFractionDigits: digits })
    labels = ticks.map(tick => format.format(tick + 0))
    // The labels must be right as well: 2.5 is not "3", and 1.25M is not "1.3M".
    const exact = written.every(value => Math.abs(Number(value.toFixed(digits)) - value) <= Math.abs(value) * 1e-9)
    if (exact && new Set(labels).size === ticks.length) break
  }
  return labels
}

/** A rectangle, with its top corners rounded and, if you like, its bottom corners too. */
export function rectPath(x: number, y: number, width: number, height: number, top = 0, bottom = 0): string {
  const a = Math.min(top, width / 2, height)
  const b = Math.min(bottom, width / 2, height - a)
  const corner = (r: number, dx: number, dy: number) => r > 0 ? `a${r},${r} 0 0 1 ${dx * r},${dy * r}` : ''
  return `M${x},${y + a}${corner(a, 1, -1)}h${width - 2 * a}${corner(a, 1, 1)}v${height - a - b}${corner(b, -1, 1)}h${2 * b - width}${corner(b, -1, -1)}Z`
}
