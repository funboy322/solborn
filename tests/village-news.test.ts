import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildEdition, cleanEvent, dateLine, milestones, type VillageEvent } from '../src/lib/village/news'

test('milestones: new coins and forward moves only', () => {
  const best = { dad: 'hatchlings', sborn: 'graduates', old: 'growing' }
  const { events, updates } = milestones(
    best,
    [
      { slug: 'dad', ticker: 'DAD', district: 'growing' },
      { slug: 'sborn', ticker: 'SBORN', district: 'graduates' },
      { slug: 'old', ticker: 'OLD', district: 'hatchlings' },
      { slug: 'neo', ticker: 'NEO', district: 'eggs' },
    ],
    7,
  )
  assert.deepEqual(updates, { dad: 'growing', neo: 'eggs' })
  assert.deepEqual(events, [
    { slug: 'dad', ticker: 'DAD', from: 'hatchlings', to: 'growing', at: 7 },
    { slug: 'neo', ticker: 'NEO', from: null, to: 'eggs', at: 7 },
  ])
})

test('milestones ignores junk in the stored best', () => {
  const { events } = milestones({ dad: 'mars' }, [{ slug: 'dad', ticker: 'DAD', district: 'eggs' }], 1)
  assert.equal(events[0].from, null)
})

test('cleanEvent', () => {
  assert.equal(cleanEvent(null), null)
  assert.equal(cleanEvent({ slug: 'a', ticker: 'A', from: null, to: 'moon', at: 1 }), null)
  assert.deepEqual(cleanEvent('{"slug":"a","ticker":"A","from":"eggs","to":"hatchlings","at":5}'), {
    slug: 'a',
    ticker: 'A',
    from: 'eggs',
    to: 'hatchlings',
    at: 5,
  })
})

const ev = (slug: string, from: VillageEvent['from'], to: VillageEvent['to'], at = 1): VillageEvent => ({
  slug,
  ticker: slug.toUpperCase(),
  from,
  to,
  at,
})

test('a quiet day says so', () => {
  const e = buildEdition(1, [], [], [])
  assert.equal(e.headline, 'A quiet day in the village')
  assert.deepEqual(e.stories, [])
  assert.equal(e.flowers, null)
})

test('the furthest milestone leads, one story per coin', () => {
  const e = buildEdition(
    1,
    [ev('a', null, 'eggs', 1), ev('b', 'growing', 'almost', 2), ev('a', 'eggs', 'hatchlings', 3), ev('b', 'growing', 'almost', 4)],
    [],
    [],
  )
  assert.equal(e.headline, '$B is almost there')
  assert.equal(e.stories.length, 2)
  assert.equal(e.stories[1].text, "$A moved in and hatched the same day: it's live on pump.fun.")
})

test('several of the same milestone are counted', () => {
  assert.equal(buildEdition(1, [ev('a', 'almost', 'graduates'), ev('b', 'almost', 'graduates')], [], []).headline, '$A and 1 more graduated to PumpSwap')
  assert.equal(buildEdition(1, [ev('a', null, 'eggs'), ev('b', null, 'eggs'), ev('c', null, 'eggs')], [], []).headline, '3 new eggs moved in')
})

test('without moves, Most loved then flowers make the headline', () => {
  const loved = [{ slug: 'dad', ticker: 'dad', count: 4 }]
  const flowers = [
    { slug: 'x', ticker: 'X', count: 1 },
    { slug: 'y', ticker: 'Y', count: 2 },
  ]
  assert.equal(buildEdition(1, [], loved, flowers).headline, '$DAD was the most loved coin')
  const f = buildEdition(1, [], [], flowers)
  assert.equal(f.headline, '$Y got the most flowers')
  assert.deepEqual(f.flowers, { slug: 'y', ticker: '$Y', count: 2 })
})

test('dateLine is in UTC', () => {
  assert.equal(dateLine(Math.floor(Date.UTC(2026, 11, 25, 23) / 86_400_000)), 'Friday, Dec 25, 2026')
})
