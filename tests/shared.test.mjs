import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { useRaf } from '../library/_shared/useRaf.ts'

let queued
const frame = now => {
  const callbacks = queued
  queued = new Map()
  for (const callback of callbacks.values()) callback(now)
}
beforeEach(() => {
  queued = new Map()
  let id = 0
  globalThis.requestAnimationFrame = (callback) => { queued.set(++id, callback); return id }
  globalThis.cancelAnimationFrame = id => queued.delete(id)
})
afterEach(() => { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame })

test('all subscribers share one loop, which stops after the last leaves', () => {
  const calls = []
  const stopA = useRaf().add((time, delta) => calls.push(['a', time, delta]))
  const stopB = useRaf().add(() => calls.push(['b']))
  assert.equal(queued.size, 1)
  frame(1000)
  frame(1016)
  assert.deepEqual(calls, [['a', 0, 0], ['b'], ['a', 0.016, 16], ['b']])
  stopA()
  stopB()
  assert.equal(queued.size, 0)
})
test('a long pause does not become one huge step', () => {
  const deltas = []
  const stop = useRaf().add((_, delta) => deltas.push(delta))
  frame(0)
  frame(5000)
  stop()
  assert.deepEqual(deltas, [0, 50])
})
test('a subscriber can leave during a frame', () => {
  let calls = 0
  const stop = useRaf().add(() => { calls++; stop() })
  frame(0)
  assert.equal(calls, 1)
  assert.equal(queued.size, 0)
})
test('does nothing on the server', () => {
  delete globalThis.requestAnimationFrame
  assert.doesNotThrow(() => useRaf().add(() => {})())
})
test('leaving and rejoining within one frame keeps a single loop', () => {
  let stop
  const callback = () => { stop(); stop = useRaf().add(callback) }
  stop = useRaf().add(callback)
  frame(0)
  assert.equal(queued.size, 1)
  stop()
  assert.equal(queued.size, 0)
})
