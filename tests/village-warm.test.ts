import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isWarm, WARM_MS, warmLine } from '../src/lib/village/warm'

test('a house is warm for its first day only', () => {
  const now = 10 * WARM_MS
  assert.equal(isWarm(now - 1000, now), true)
  assert.equal(isWarm(String(now - WARM_MS + 1), now), true)
  assert.equal(isWarm(now - WARM_MS, now), false)
  assert.equal(isWarm(now + 5000, now), false, 'not from the future')
  assert.equal(isWarm(undefined, now), false)
  assert.equal(isWarm('soon', now), false)
  assert.equal(isWarm(0, now), false)
})

test('warmLine', () => {
  assert.equal(warmLine('DAD'), 'House-warming: $DAD moved in today. Come by with your pet for a bonus acorn.')
})
