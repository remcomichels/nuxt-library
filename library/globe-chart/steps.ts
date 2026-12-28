// Divides values over a few colours. No Vue and no browser.

/** Two digits are enough for a border between colours: 1,284 becomes 1,300. */
function twoDigits(value: number, round = Math.round): number {
  if (value === 0) return 0
  const power = 10 ** (Math.floor(Math.log10(Math.abs(value))) - 1)
  return Number((round(Number((value / power).toPrecision(12))) * power).toPrecision(12))
}

/** The values where one colour ends and the next begins. Empty without values. */
export function limitsOf(all: number[], steps: number, split: 'even' | 'count'): number[] {
  const values = [...all].sort((a, b) => a - b)
  if (values.length === 0) return []
  const count = Math.min(6, Math.max(4, Math.round(steps) || 5))
  let [min, max] = [values[0]!, values.at(-1)!]
  if (split === 'count' && min < max) {
    const inner = Array.from({ length: count - 1 }, (_, i) => twoDigits(values[Math.floor((i + 1) * values.length / count)]!))
    const limits = [twoDigits(min, Math.floor), ...inner, twoDigits(max, Math.ceil)]
    const rising = limits.filter((value, i) => i === 0 || value > Math.max(...limits.slice(0, i)))
    if (rising.length > 2) return rising
  }
  if (min === max) [min, max] = min === 0 ? [0, 1] : [Math.min(0, min), Math.max(0, max)]
  // The smallest round step with which `count` steps reach from the lowest to the highest value.
  const power = 10 ** Math.floor(Math.log10((max - min) / count))
  const options = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20].map(factor => factor * power)
  const step = options.find(size => Math.floor(min / size + 1e-9) * size + count * size >= max * (1 - Math.sign(max) * 1e-9)) ?? options.at(-1)!
  const first = Math.floor(min / step + 1e-9)
  return Array.from({ length: count + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)))
}

/** Which colour a value gets, counted from 0. */
export const stepOf = (limits: number[], value: number): number =>
  Math.min(limits.length - 2, Math.max(0, limits.findLastIndex(limit => value >= limit)))
