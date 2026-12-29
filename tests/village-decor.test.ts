import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PLAIN_DECOR, cleanDecor, isDecor, isPlain } from '../src/lib/village/decor'

test('cleanDecor turns junk into the plain house', () => {
  assert.deepEqual(cleanDecor(null), PLAIN_DECOR)
  assert.deepEqual(cleanDecor('x'), PLAIN_DECOR)
  assert.deepEqual(cleanDecor({ roof: 'gold', fence: 1 }), PLAIN_DECOR)
})

test('cleanDecor keeps known parts and drops the rest', () => {
  assert.deepEqual(cleanDecor({ roof: 'pink', fence: 'hedge', garden: 'lava', extra: 'well', evil: '<script>' }), {
    roof: 'pink',
    fence: 'hedge',
    garden: 'none',
    extra: 'well',
  })
})

test('isDecor wants every part and only known ones', () => {
  assert.equal(isDecor({ roof: 'red', fence: 'wood', garden: 'flowers', extra: 'lamp' }), true)
  assert.equal(isDecor({ roof: 'red', fence: 'wood', garden: 'flowers' }), false)
  assert.equal(isDecor({ roof: 'gold', fence: 'wood', garden: 'flowers', extra: 'lamp' }), false)
  assert.equal(isDecor(null), false)
})

test('isPlain', () => {
  assert.equal(isPlain(PLAIN_DECOR), true)
  assert.equal(isPlain({ ...PLAIN_DECOR, extra: 'bench' }), false)
})
