import test from 'node:test'
import assert from 'node:assert/strict'
import { GRID, earsOf, petPixels, type PetStage } from '@/lib/pet/sprite'
import {
  fedHearts,
  idleText,
  joyHearts,
  moodLine,
  petMood,
  petStage,
  petVariant,
  stageLabel,
} from '@/lib/pet/state'
import { playerFed, playerPet, playerPetStage } from '@/lib/pet/player-pet'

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
  assert.deepEqual([0, 1, 4, 5, 19, 20, 50].map(joyHearts), [0, 1, 1, 2, 2, 3, 4])
  assert.equal(idleText(30_000), '1 min')
  assert.equal(idleText(3 * HOUR), '3 h')
  assert.equal(idleText(72 * HOUR), '3 days')
  assert.equal(moodLine(2, 'CAPY', 4 * MIN), 'Last trade 4 min ago. It’s in a good mood.')
  assert.equal(moodLine(0, 'CAPY', null), 'Hatches when $CAPY goes live on pump.fun.')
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

test('player pet hatches on the first call and grows with wins', () => {
  assert.equal(playerPetStage({ won: 0 }), 0)
  assert.equal(playerPetStage({ won: 0, firstAt: 1 }), 1)
  assert.equal(playerPetStage({ won: 3, firstAt: 1 }), 2)
  assert.equal(playerPetStage({ won: 19, firstAt: 1 }), 3)
  assert.equal(playerPetStage({ won: 20, firstAt: 1 }), 4)
  assert.equal(playerPetStage({ won: 50, firstAt: 1 }), 5)
})

test('player pet gets hungry between wins and never dies', () => {
  const t0 = Date.UTC(2026, 11, 23)
  assert.equal(playerFed({ won: 0, firstAt: t0 }, t0 + 2 * HOUR), 4)
  assert.equal(playerFed({ won: 0, firstAt: t0 }, t0 + 30 * HOUR), 2)
  assert.equal(playerFed({ won: 1, firstAt: t0, fedAt: t0 + 29 * HOUR }, t0 + 30 * HOUR), 4)
  assert.equal(playerFed({ won: 0, firstAt: t0 }, t0 + 100 * HOUR), 0)
  const pet = playerPet('0123456789abcdef', { won: 4, firstAt: t0 }, t0 + 80 * HOUR)
  assert.equal(pet.stage, 2)
  assert.equal(pet.mood, 'asleep')
  assert.equal(pet.stageText, 'Kid · 4 races won · 4 more to grow')
  assert.equal(playerPet('0123456789abcdef', { won: 0 }, t0).moodText, 'Hatches with your first call.')
  assert.equal(playerPet('0123456789abcdef', { won: 51, firstAt: t0 }, t0).stageText, 'Champion · 51 races won')
})

test('a beta pet swaps black and blue, and only the first 50 coins get one', async () => {
  const { petPixels } = await import('@/lib/pet/sprite')
  const { betaNumberFromRank } = await import('@/lib/pet/beta')
  const look = { stage: 3, mood: 'happy', variant: 2, frame: 0 } as const
  const plain = petPixels(look)
  const beta = petPixels({ ...look, beta: true })
  assert.equal(beta.length, plain.length)
  const swap = { k: 'b', b: 'k', w: 'w' } as const
  plain.forEach((p, i) => assert.equal(beta[i].ink, swap[p.ink]))
  assert.equal(betaNumberFromRank(0), 1)
  assert.equal(betaNumberFromRank(49), 50)
  assert.equal(betaNumberFromRank(50), null)
  assert.equal(betaNumberFromRank(null), null)
})

test('fans line counts people and names the board place', async () => {
  const { fansLine } = await import('@/lib/pet/state')
  assert.equal(fansLine(0, null, 'FROG'), 'Pet $FROG to put it on today’s Most loved board.')
  assert.equal(fansLine(4, 1, 'FROG'), 'Pet $FROG to move it up today’s Most loved board.')
  assert.equal(fansLine(5, 2, 'FROG'), '5 people petted it today · #2 on today’s Most loved board.')
  assert.equal(fansLine(1200, null, 'FROG'), '1,200 people petted it today.')
})

test('care days count toward growth next to races won', async () => {
  const { playerPet } = await import('@/lib/pet/player-pet')
  const pet = playerPet('0123456789abcdef', { won: 2, firstAt: 1, careDays: 6 }, 2)
  assert.equal(pet.stage, 3)
  assert.equal(pet.stageText, 'Teen · 2 races won, 6 days of care · 12 more to grow')
})
