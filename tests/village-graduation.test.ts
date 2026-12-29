import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isParty, partyGuests, PARTY_ACORNS, PARTY_HAT, PARTY_MS } from '../src/lib/village/graduation'
import { buildEdition, type VillageEvent } from '../src/lib/village/news'
import { buyHat, freshPlayer, partyGift } from '../src/lib/village/requests'

test('a party lasts a day', () => {
  const now = 10 * PARTY_MS
  assert.equal(isParty(String(now - 1000), now), true)
  assert.equal(isParty(now - PARTY_MS, now), false)
  assert.equal(isParty(now + 1, now), false)
  assert.equal(isParty(undefined, now), false)
})

test('the cap is a gift: worn at once, kept once, never sold', () => {
  const p = { ...freshPlayer(1), acorns: 100 }
  assert.deepEqual(buyHat(p, PARTY_HAT), { error: 'no-hat' })
  const once = partyGift(p)
  assert.deepEqual([once.hats, once.hat, once.acorns], [[PARTY_HAT], PARTY_HAT, 100 + PARTY_ACORNS])
  assert.deepEqual(partyGift(once).hats, [PARTY_HAT])
})

test('neighbours come, hatched ones first, the host is not its own guest', () => {
  const c = (slug: string, stage: number) => ({ slug, stage })
  assert.deepEqual(partyGuests([c('egg', 0), c('host', 5), c('dad', 1)], 'host').map((x) => x.slug), ['dad', 'egg'])
})

test('a coin that moved in already graduated did not graduate today', () => {
  const ev = (slug: string, from: VillageEvent['from'], to: VillageEvent['to']): VillageEvent => ({ slug, ticker: slug, from, to, at: 1 })
  const old = buildEdition(1, [ev('old', null, 'graduates')], [], [])
  assert.equal(old.headline, '$OLD moved into the village')
  assert.equal(old.stories[0].text, '$OLD moved into the village, already on PumpSwap.')
  const both = buildEdition(1, [ev('old', null, 'graduates'), ev('new', 'almost', 'graduates')], [], [])
  assert.equal(both.headline, '$NEW graduated to PumpSwap')
  const lesser = buildEdition(1, [ev('old', null, 'graduates'), ev('dad', 'eggs', 'hatchlings')], [], [])
  assert.equal(lesser.headline, '$DAD hatched on pump.fun')
})
