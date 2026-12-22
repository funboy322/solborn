import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_INITIAL_REAL_TOKEN_RESERVES,
  formatPct,
  formatSol,
  sharePct,
  statsFromCurve,
} from '@/lib/coin-stats'

// A live mainnet curve read on 2026-12-22.
const LIVE = {
  virtualTokenReserves: BigInt('1005769444376153'),
  virtualQuoteReserves: BigInt(32_005_347_556),
  realTokenReserves: BigInt(725_869_444_376_153),
  tokenTotalSupply: BigInt('1000000000000000'),
  complete: false,
}

test('market cap matches the curve price', () => {
  const s = statsFromCurve(LIVE, DEFAULT_INITIAL_REAL_TOKEN_RESERVES)
  assert.equal(s.graduated, false)
  assert.ok(s.marketCapSol !== null && Math.abs(s.marketCapSol - 31.8217) < 0.001)
})

test('progress counts tokens sold off the curve', () => {
  const s = statsFromCurve(LIVE, DEFAULT_INITIAL_REAL_TOKEN_RESERVES)
  assert.equal(s.progressPct, 8.47)
})

test('a fresh curve is at 0% and a complete one is graduated', () => {
  const fresh = { ...LIVE, realTokenReserves: DEFAULT_INITIAL_REAL_TOKEN_RESERVES }
  assert.equal(statsFromCurve(fresh, DEFAULT_INITIAL_REAL_TOKEN_RESERVES).progressPct, 0)
  const done = { ...LIVE, virtualTokenReserves: BigInt(0), virtualQuoteReserves: BigInt(0), realTokenReserves: BigInt(0), complete: true }
  assert.deepEqual(statsFromCurve(done, DEFAULT_INITIAL_REAL_TOKEN_RESERVES), {
    marketCapSol: null,
    progressPct: 100,
    graduated: true,
  })
})

test('odd reserves never give a negative or NaN progress', () => {
  const odd = { ...LIVE, realTokenReserves: DEFAULT_INITIAL_REAL_TOKEN_RESERVES + BigInt(5) }
  assert.equal(statsFromCurve(odd, DEFAULT_INITIAL_REAL_TOKEN_RESERVES).progressPct, 0)
  assert.equal(statsFromCurve(LIVE, BigInt(0)).progressPct, 0)
})

test('share of supply', () => {
  assert.equal(sharePct(BigInt(21_000_000_000_000), BigInt('1000000000000000')), 2.1)
  assert.equal(sharePct(BigInt(0), BigInt('1000000000000000')), 0)
  assert.equal(sharePct(BigInt(5), BigInt(0)), 0)
})

test('formatting', () => {
  assert.equal(formatSol(31.8217), '31.8 SOL')
  assert.equal(formatSol(1204.4), '1,204 SOL')
  assert.equal(formatPct(8.47), '8.5%')
  assert.equal(formatPct(42.6), '43%')
  assert.equal(formatPct(0.04), 'under 0.1%')
  assert.equal(formatPct(0), '0%')
})
