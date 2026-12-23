import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanCoinText,
  isPublicId,
  looksStandard,
  makePairs,
  outcomeOf,
  playerName,
  roundIdAt,
  roundOfPair,
  roundWindow,
  scoreLine,
  standardCapAt,
} from '@/lib/race'

test('rounds are 4-hour windows and pair ids carry their round', () => {
  const now = Date.UTC(2026, 11, 23, 9, 30)
  const id = roundIdAt(now)
  const w = roundWindow(id)
  assert.equal(w.opensAt, Date.UTC(2026, 11, 23, 8, 0))
  assert.equal(w.closesAt, Date.UTC(2026, 11, 23, 12, 0))
  assert.equal(roundOfPair(`${id}-3`), id)
  assert.equal(roundOfPair('abc'), null)
  assert.equal(roundOfPair(`${id}-12`), null)
  assert.equal(roundOfPair(5), null)
})

test('the coin that sold more of its curve wins, small gaps tie', () => {
  assert.equal(outcomeOf('a', 10, 40, 20, 45), 'won') // +10 vs +5
  assert.equal(outcomeOf('b', 10, 40, 20, 45), 'lost')
  assert.equal(outcomeOf('a', 30, 30, 25, 28), 'lost') // both fell, b fell less
  assert.equal(outcomeOf('a', 12, 50, 12.05, 50), 'tied')
  assert.equal(outcomeOf('b', 10, 10, 100, 60), 'lost') // a graduated
})

test('standard curve market cap matches mainnet readings', () => {
  assert.ok(Math.abs(standardCapAt(0) - 27.96) < 0.05)
  assert.ok(Math.abs(standardCapAt(28.6) - 44.9) < 0.3)
  assert.ok(Math.abs(standardCapAt(80.5) - 170.3) < 2)
  assert.equal(looksStandard(28.6, 44.9), true)
  assert.equal(looksStandard(89, 3.4), false) // quoted in another token
  assert.equal(looksStandard(10.1, 93.4), false)
  assert.equal(looksStandard(10, null), false)
})

test('coin names: short printable text only', () => {
  assert.equal(cleanCoinText('  Weird   Cat ', 32), 'Weird Cat')
  assert.equal(cleanCoinText('visit https://x.io', 32), null)
  assert.equal(cleanCoinText('pump.com', 32), null)
  assert.equal(cleanCoinText('🐸 Moon Frog', 32), null)
  assert.equal(cleanCoinText('A'.repeat(40), 32), null)
  assert.equal(cleanCoinText(undefined, 32), null)
})

test('pairs neighbours by progress', () => {
  const coins = [50, 3, 48, 5, 20, 22, 70].map((p, i) => ({ mint: `m${i}`, symbol: `S${i}`, name: `N${i}`, progressPct: p }))
  const pairs = makePairs(coins, 7, 4, () => true)
  assert.equal(pairs.length, 3)
  assert.deepEqual(
    pairs.map((p) => [p.a.symbol, p.b.symbol]),
    [
      ['S1', 'S3'],
      ['S4', 'S5'],
      ['S2', 'S0'],
    ],
  )
  assert.equal(pairs[2].id, '7-2')
  assert.equal(makePairs(coins, 7, 1, () => false)[0].a.symbol, 'S3')
})

test('player names are stable and public ids are checked', () => {
  assert.equal(playerName('0123456789abcdef'), playerName('0123456789abcdef'))
  assert.match(playerName('ffffffffffffffff'), /^[A-Z][a-z]+ [A-Z][a-z]+ \d{1,2}$/)
  assert.equal(isPublicId('0123456789abcdef'), true)
  assert.equal(isPublicId('0123456789ABCDEF'), false)
})

test('score line counts settled calls, not ties', () => {
  assert.equal(scoreLine({ won: 7, lost: 2, tied: 1 }), '7 of 9 called right')
  assert.equal(scoreLine({ won: 0, lost: 0, tied: 0 }), 'No calls settled yet')
  assert.equal(scoreLine({ won: 0, lost: 0, tied: 2 }), '2 ties so far')
})
