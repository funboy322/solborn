import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CONFIRMATION_MARGIN_BLOCKS,
  decidePendingDeploy,
  MAX_RETRY_MS,
  MS_PER_BLOCK,
  parsePendingDeploy,
} from '@/lib/pump/pending-deploy'

const MINT = 'So11111111111111111111111111111111111111112'
const pending = { mint: MINT, lastValidBlockHeight: 1_000 }
const expiresAfter = 1_000 + CONFIRMATION_MARGIN_BLOCKS

test('no record: a new deploy may be built', () => {
  assert.deepEqual(decidePendingDeploy(null, false, 5), { kind: 'clear' })
})

test('landed mint wins, whatever the block height', () => {
  assert.deepEqual(decidePendingDeploy(pending, true, 0), { kind: 'landed', mint: MINT })
  assert.deepEqual(decidePendingDeploy(pending, true, 10_000_000), { kind: 'landed', mint: MINT })
})

test('not landed and blockhash still valid: refuse with a retry estimate', () => {
  const d = decidePendingDeploy(pending, false, 990)
  assert.equal(d.kind, 'pending')
  assert.equal(d.kind === 'pending' && d.retryInMs, (expiresAfter - 990 + 1) * MS_PER_BLOCK)
})

test('refuses up to and including the last block it could still show in', () => {
  assert.equal(decidePendingDeploy(pending, false, 1_000).kind, 'pending')
  assert.equal(decidePendingDeploy(pending, false, expiresAfter).kind, 'pending')
  assert.deepEqual(decidePendingDeploy(pending, false, expiresAfter + 1), { kind: 'clear' })
})

test('retry wait is capped at 90 s', () => {
  const d = decidePendingDeploy(pending, false, 0)
  assert.deepEqual(d, { kind: 'pending', retryInMs: MAX_RETRY_MS })
})

test('a days-old record whose mint never landed blocks nothing', () => {
  // ~7 days of blocks later, still inside the Redis TTL.
  assert.deepEqual(decidePendingDeploy(pending, false, 1_000 + 1_500_000), { kind: 'clear' })
})

test('parsePendingDeploy reads objects and JSON strings, rejects junk', () => {
  assert.deepEqual(parsePendingDeploy(pending), pending)
  assert.deepEqual(parsePendingDeploy(JSON.stringify(pending)), pending)
  assert.equal(parsePendingDeploy(null), null)
  assert.equal(parsePendingDeploy(MINT), null)
  assert.equal(parsePendingDeploy({ mint: 'bad', lastValidBlockHeight: 1 }), null)
  assert.equal(parsePendingDeploy({ mint: MINT }), null)
  assert.equal(parsePendingDeploy({ mint: MINT, lastValidBlockHeight: '1' }), null)
  assert.equal(parsePendingDeploy({ mint: MINT, lastValidBlockHeight: Number.NaN }), null)
})
