import test from 'node:test'
import assert from 'node:assert/strict'
import { SBORN_HOLDER_MIN_TOKENS, SBORN_TOKEN_ADDRESS, isSbornHolder } from '@/lib/sborn'
import { isMintAddress } from '@/lib/mint-address'

test('holder threshold is inclusive', () => {
  assert.equal(isSbornHolder(SBORN_HOLDER_MIN_TOKENS), true)
  assert.equal(isSbornHolder(SBORN_HOLDER_MIN_TOKENS - 1), false)
  assert.equal(isSbornHolder(0), false)
})

test('the $SBORN mint is a valid address', () => {
  assert.equal(isMintAddress(SBORN_TOKEN_ADDRESS), true)
})
