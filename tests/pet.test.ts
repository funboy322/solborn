import test from 'node:test'
import assert from 'node:assert/strict'
import { GRID, earsOf, petPixels, type PetStage } from '@/lib/pet/sprite'
import {
  fedHearts,
  idleText,
  joyHearts,
  moodLine,
  patsLine,
  petMood,
  petStage,
  petVariant,
  stageLabel,
} from '@/lib/pet/state'

const MIN = 60_000
const HOUR = 60 * MIN
const stats = (progressPct: number, graduated = false) => ({ marketCapSol: 40, progressPct, graduated })

test('stage follows the curve', () => {
  assert.equal(petStage(false, null), 0)
  assert.equal(petStage(true, null), 1)
  assert.equal(petStage(true, stats(10)), 1)
  assert.equal(petStage(true, stats(25)), 2)
  assert.equal(petStage(true, stats(60)), 3)
  assert.equal(petStage(true, stats(99)), 4)
  assert.equal(petStage(true, stats(100, true)), 5)
  assert.equal(stageLabel(3, stats(52.7)), 'Teen · 52% of the curve sold')
  assert.equal(stageLabel(0, null), 'Egg · not launched yet')
})

test('mood and Fed hearts follow the last trade', () => {
  assert.equal(petMood(2, 5 * MIN), 'happy')
  assert.equal(petMood(2, 3 * HOUR), 'calm')
  assert.equal(petMood(2, 9 * HOUR), 'hungry')
  assert.equal(petMood(2, 30 * HOUR), 'asleep')
  assert.equal(petMood(0, 30 * HOUR), 'calm')
  assert.equal(petMood(2, null), 'calm')
  assert.deepEqual([5 * MIN, HOUR, 3 * HOUR, 9 * HOUR, 30 * HOUR].map((t) => fedHearts(2, t)), [4, 3, 2, 1, 0])
  assert.equal(fedHearts(0, MIN), 0)
})

test('Joy hearts and lines', () => {
  assert.deepEqual([0, 1, 10, 50, 200].map(joyHearts), [0, 1, 2, 3, 4])
  assert.equal(idleText(30_000), '1 min')
  assert.equal(idleText(3 * HOUR), '3 h')
  assert.equal(idleText(72 * HOUR), '3 days')
  assert.equal(moodLine(2, 'CAPY', 4 * MIN), 'Last trade 4 min ago. It’s in a good mood.')
  assert.equal(moodLine(0, 'CAPY', null), 'Hatches when $CAPY goes live on pump.fun.')
  assert.equal(patsLine(0), 'Nobody has petted it today.')
  assert.equal(patsLine(1212), 'Petted 1,212 times today.')
})

test('every coin gets a stable creature', () => {
  assert.equal(petVariant('capy'), petVariant('capy'))
  assert.notEqual(petVariant('capy'), petVariant('moth'))
  const kinds = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].map((s) => earsOf(petVariant(s))))
  assert.ok(kinds.size >= 3)
})

test('sprites stay on the grid for every stage, mood and variant', () => {
  for (const stage of [0, 1, 2, 3, 4, 5] as PetStage[])
    for (const mood of ['happy', 'calm', 'hungry', 'asleep'] as const)
      for (let variant = 0; variant < 24; variant++)
        for (const frame of [0, 1] as const) {
          const px = petPixels({ stage, mood, variant, frame })
          assert.ok(px.length > 20)
          for (const p of px) assert.ok(p.x >= 0 && p.y >= 0 && p.x < GRID && p.y < GRID)
        }
  // The crown only appears once the coin graduates.
  const blue = (stage: PetStage) => petPixels({ stage, mood: 'calm', variant: 0, frame: 0 }).filter((p) => p.ink === 'b').length
  assert.equal(blue(4), 0)
  assert.ok(blue(5) >= 10)
})
