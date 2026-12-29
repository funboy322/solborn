import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countsOf, flowerColor, tracesLine } from '../src/lib/village/traces'

test('countsOf keeps positive whole counts and drops junk', () => {
  assert.deepEqual(countsOf(null), {})
  assert.deepEqual(countsOf('x'), {})
  assert.deepEqual(countsOf({ dad: '3', sborn: 2, bad: 'lots', zero: 0, neg: -4, half: 2.7 }), { dad: 3, sborn: 2, half: 2 })
})

test('flowerColor is stable and stays in the palette', () => {
  const palette = ['a', 'b', 'c', 'd']
  assert.equal(flowerColor('dad', 0, palette), flowerColor('dad', 0, palette))
  const seen = new Set<string>()
  for (let n = 0; n < 20; n++) {
    const c = flowerColor('dad', n, palette)
    assert.ok(palette.includes(c))
    seen.add(c)
  }
  assert.ok(seen.size > 1, 'flowers at one door are not all one colour')
})

test('tracesLine', () => {
  assert.equal(tracesLine({ guests: 0, flowers: 0 }), 'No guests yet today.')
  assert.equal(tracesLine({ guests: 1, flowers: 0 }), '1 guest today')
  assert.equal(tracesLine({ guests: 4, flowers: 1 }), '4 guests today · 1 flower')
  assert.equal(tracesLine({ guests: 4, flowers: 3 }), '4 guests today · 3 flowers')
})
