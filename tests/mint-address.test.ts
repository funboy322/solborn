import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isMintAddress, pumpFunCoinUrl } from '@/lib/mint-address'

const MINT = 'So11111111111111111111111111111111111111112'

test('isMintAddress accepts base58 addresses of 32-44 characters', () => {
  assert.equal(isMintAddress(MINT), true)
  assert.equal(isMintAddress('1'.repeat(32)), true)
})

test('isMintAddress rejects non-strings, wrong lengths and non-base58 characters', () => {
  for (const bad of [undefined, null, 42, {}, '', 'Mint111', '1'.repeat(45), `0${MINT.slice(1)}`, `${MINT.slice(0, -1)}l`, ` ${MINT}`]) {
    assert.equal(isMintAddress(bad), false, String(bad))
  }
})

test('pumpFunCoinUrl builds the link only from a valid address', () => {
  assert.equal(pumpFunCoinUrl(MINT), `https://pump.fun/coin/${MINT}`)
  assert.equal(pumpFunCoinUrl('javascript:alert(1)'), null)
  assert.equal(pumpFunCoinUrl(undefined), null)
})
