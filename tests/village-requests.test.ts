import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ACORNS_PER_DAY,
  REQUEST_ACORNS,
  asksToday,
  buyHat,
  complete,
  freshPlayer,
  lostItem,
  lostNear,
  onDay,
  pickUp,
  requestKind,
  requestText,
  wearHat,
  type VillagePlayer,
} from '../src/lib/village/requests'

test('a coin asks the same thing all day, and it changes between days', () => {
  assert.equal(requestKind('dad', 100), requestKind('dad', 100))
  const kinds = new Set(Array.from({ length: 30 }, (_, d) => requestKind('dad', d)))
  assert.ok(kinds.size >= 2)
  assert.equal(lostItem('dad', 5), lostItem('dad', 5))
})

test('eggs ask for nothing', () => {
  assert.equal(asksToday(0), false)
  assert.equal(asksToday(1), true)
})

test('a lost item lies by another coin, or on its own street when alone', () => {
  assert.equal(lostNear('dad', 1, ['dad']), null)
  assert.equal(lostNear('dad', 1, ['dad', 'sborn']), 'sborn')
  const near = lostNear('dad', 3, ['dad', 'a', 'b', 'c'])
  assert.ok(near && near !== 'dad')
})

test('request text names the coin and what it wants', () => {
  assert.match(requestText('feed', 'DAD', 'hat', null), /\$DAD is hungry/)
  assert.match(requestText('find', 'DAD', 'sock', 'SBORN'), /sock near \$SBORN/)
})

test('finishing a request pays acorns once a day, up to the cap', () => {
  let p: VillagePlayer = freshPlayer(10)
  const r = complete(p, 'dad')
  assert.ok('player' in r)
  p = r.player
  assert.equal(p.acorns, REQUEST_ACORNS)
  assert.deepEqual(complete(p, 'dad'), { error: 'done' })
  p = { ...p, earned: ACORNS_PER_DAY - 2 }
  const capped = complete(p, 'sborn')
  assert.ok('player' in capped)
  assert.equal(capped.earned, 2)
  const past = complete({ ...capped.player }, 'frog')
  assert.ok('player' in past)
  assert.equal(past.earned, 0)
})

test('a new day clears what was done and carried, and keeps acorns and hats', () => {
  const p: VillagePlayer = { acorns: 40, earned: 30, done: ['dad'], carry: 'sborn', day: 1, hats: ['cap'], hat: 'cap' }
  assert.deepEqual(onDay(p, 2), { acorns: 40, earned: 0, done: [], carry: null, day: 2, hats: ['cap'], hat: 'cap' })
  assert.equal(onDay(p, 1), p)
})

test('carry one lost item at a time; returning it finishes the request', () => {
  const p = freshPlayer(1)
  const a = pickUp(p, 'dad')
  assert.ok(!('error' in a))
  assert.deepEqual(pickUp(a, 'sborn'), { error: 'carrying-other' })
  const r = complete(a, 'dad')
  assert.ok('player' in r)
  assert.equal(r.player.carry, null)
})

test('hats cost acorns, are bought once, and only owned ones can be worn', () => {
  const p = { ...freshPlayer(1), acorns: 12 }
  assert.deepEqual(buyHat(p, 'crown'), { error: 'too-few-acorns' })
  assert.deepEqual(buyHat(p, 'nope'), { error: 'no-hat' })
  const b = buyHat(p, 'cap')
  assert.ok(!('error' in b))
  assert.equal(b.acorns, 2)
  assert.equal(b.hat, 'cap')
  assert.deepEqual(buyHat({ ...b, acorns: 99 }, 'cap'), { error: 'owned' })
  assert.deepEqual(wearHat(b, 'crown'), { error: 'not-owned' })
  assert.equal((wearHat(b, null) as VillagePlayer).hat, null)
})
