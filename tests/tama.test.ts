import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  GAME_SNACKS_PER_DAY,
  GAME_SNACK_SCORE,
  SLEEP_MS,
  act,
  freshNeeds,
  giftSize,
  hearts,
  needsAt,
  nextStreak,
  tamaMood,
} from '@/lib/pet/tama'

const HOUR = 60 * 60 * 1000

test('needs drain while awake and never go below zero', () => {
  const n = needsAt(freshNeeds(0), 8 * HOUR)
  assert.ok(n.food > 25 && n.food < 35, `food ${n.food}`)
  assert.equal(needsAt(freshNeeds(0), 100 * HOUR).food, 0)
  assert.equal(tamaMood(needsAt(freshNeeds(0), 100 * HOUR), 100 * HOUR), 'asleep')
})

test('sleep refills energy in an hour and the pet wakes by itself', () => {
  const tired = { ...freshNeeds(0), energy: 10 }
  const r = act(tired, 'sleep', 0, { snacks: 0, gameSnacksToday: 0 })
  assert.ok(r.ok)
  const later = needsAt(r.ok ? r.needs : tired, SLEEP_MS + 1)
  assert.equal(later.energy, 100)
  assert.equal(later.sleepUntil, 0)
  assert.equal(tamaMood(r.ok ? r.needs : tired, HOUR / 2), 'asleep')
})

test('feeding costs a snack and needs one', () => {
  const hungry = { ...freshNeeds(0), food: 20 }
  assert.deepEqual(act(hungry, 'feed', 0, { snacks: 0, gameSnacksToday: 0 }), { ok: false, error: 'no-snacks' })
  const r = act(hungry, 'feed', 0, { snacks: 3, gameSnacksToday: 0 })
  assert.ok(r.ok && r.needs.food === 55 && r.snacksUsed === 1)
})

test('a good game earns a snack, up to the daily cap; a tired pet cannot play', () => {
  const n = freshNeeds(0)
  const good = act(n, 'game', 0, { snacks: 0, score: GAME_SNACK_SCORE, gameSnacksToday: 0 })
  assert.ok(good.ok && good.earned === 1)
  const capped = act(n, 'game', 0, { snacks: 0, score: 99, gameSnacksToday: GAME_SNACKS_PER_DAY })
  assert.ok(capped.ok && capped.earned === 0)
  assert.deepEqual(act({ ...n, energy: 5 }, 'game', 0, { snacks: 0, gameSnacksToday: 0 }), { ok: false, error: 'too-tired' })
})

test('hearts, streaks and the daily gift', () => {
  assert.deepEqual([0, 1, 25, 26, 100].map(hearts), [0, 1, 1, 2, 4])
  assert.equal(nextStreak(null, 0, 10), 1)
  assert.equal(nextStreak(9, 3, 10), 4)
  assert.equal(nextStreak(7, 3, 10), 1)
  assert.equal(nextStreak(10, 4, 10), 4)
  assert.deepEqual([1, 6, 7].map(giftSize), [2, 2, 3])
})

test('the coin page line about its creator looking after it', async () => {
  const { creatorCareLine } = await import('@/lib/pet/state')
  const DAY = 24 * HOUR
  const now = 100 * DAY + 5 * HOUR
  assert.equal(creatorCareLine(null, now), null)
  assert.equal(creatorCareLine(now - HOUR, now), 'Its creator looked after it today.')
  assert.equal(creatorCareLine(now - DAY, now), 'Its creator looked after it yesterday.')
  assert.equal(creatorCareLine(now - 3 * DAY, now), 'Its creator last looked after it 3 days ago.')
})
