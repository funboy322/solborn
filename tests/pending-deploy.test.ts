import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CONFIRMATION_MARGIN_BLOCKS,
  decidePendingDeploy,
  decidePrepare,
  isTokenMintOwner,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  type PendingDeploy,
  type PrepareLookups,
  MAX_RETRY_MS,
  MS_PER_BLOCK,
  parsePendingDeploy,
} from '@/lib/pump/pending-deploy'

const MINT = 'So11111111111111111111111111111111111111112'
const OWNER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const OTHER_WALLET = '7EYnhQoR9YM3N7UoaKRoA44Uy8JeaZV3qyouov87awMs'
const SYSTEM_PROGRAM = '11111111111111111111111111111111'
const pending: PendingDeploy = { mint: MINT, lastValidBlockHeight: 1_000, owner: OWNER }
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
  assert.equal(parsePendingDeploy({ mint: MINT, lastValidBlockHeight: 1 }), null, 'owner is required')
  assert.equal(parsePendingDeploy({ mint: MINT, lastValidBlockHeight: '1' }), null)
  assert.equal(parsePendingDeploy({ mint: MINT, lastValidBlockHeight: Number.NaN }), null)
})

test('isTokenMintOwner accepts SPL Token and Token-2022 only', () => {
  assert.equal(isTokenMintOwner(TOKEN_PROGRAM_ID), true)
  assert.equal(isTokenMintOwner(TOKEN_2022_PROGRAM_ID), true)
  assert.equal(isTokenMintOwner(SYSTEM_PROGRAM), false)
  assert.equal(isTokenMintOwner(null), false)
})

// ---------------------------------------------------------------------------
// decidePrepare: the route's order of checks.

function lookups(opts: {
  pending?: PendingDeploy | null
  accountOwner?: string | null
  height?: number
}): PrepareLookups & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    pending: async () => {
      calls.push('pending')
      return opts.pending ?? null
    },
    accountOwner: async (address) => {
      calls.push(`account:${address}`)
      return opts.accountOwner ?? null
    },
    blockHeight: async () => {
      calls.push('height')
      if (opts.height === undefined) throw new Error('height not expected')
      return opts.height
    },
  }
}

const mine = { user: OWNER, owner: OWNER, storedMint: undefined }

test('prepare: not the owner is refused before any lookup', async () => {
  const l = lookups({ pending })
  assert.deepEqual(await decidePrepare({ ...mine, user: OTHER_WALLET }, l), { kind: 'not-owner' })
  assert.deepEqual(await decidePrepare({ ...mine, owner: null }, l), { kind: 'not-owner' })
  assert.deepEqual(l.calls, [])
})

test('prepare: a stored address means already deployed, no chain lookup', async () => {
  const l = lookups({ pending })
  assert.deepEqual(await decidePrepare({ ...mine, storedMint: MINT }, l), { kind: 'already-deployed', mint: MINT })
  assert.deepEqual(await decidePrepare({ ...mine, storedMint: 'junk' }, l), { kind: 'already-deployed', mint: null })
  assert.deepEqual(l.calls, [])
})

test('prepare: no pending record builds', async () => {
  assert.deepEqual(await decidePrepare(mine, lookups({ pending: null })), { kind: 'build' })
})

test('prepare: a pending mint owned by a token program has landed', async () => {
  for (const program of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    const l = lookups({ pending, accountOwner: program })
    assert.deepEqual(await decidePrepare(mine, l), { kind: 'landed', mint: MINT })
    assert.deepEqual(l.calls, ['pending', `account:${MINT}`])
  }
})

test('prepare: a dust-funded system account does not count as landed', async () => {
  const stillValid = lookups({ pending, accountOwner: SYSTEM_PROGRAM, height: 999 })
  assert.equal((await decidePrepare(mine, stillValid)).kind, 'pending')
  const expired = lookups({ pending, accountOwner: SYSTEM_PROGRAM, height: 5_000 })
  assert.deepEqual(await decidePrepare(mine, expired), { kind: 'build' })
})

test('prepare: pending and not yet expired is refused with a wait', async () => {
  const d = await decidePrepare(mine, lookups({ pending, accountOwner: null, height: 1_000 }))
  assert.deepEqual(d, { kind: 'pending', retryInMs: (CONFIRMATION_MARGIN_BLOCKS + 1) * MS_PER_BLOCK })
})

test('prepare: pending but expired builds', async () => {
  const d = await decidePrepare(mine, lookups({ pending, accountOwner: null, height: expiresAfter + 1 }))
  assert.deepEqual(d, { kind: 'build' })
})

test('prepare: a record from a previous owner is ignored', async () => {
  const l = lookups({ pending: { ...pending, owner: OTHER_WALLET }, accountOwner: TOKEN_PROGRAM_ID })
  assert.deepEqual(await decidePrepare(mine, l), { kind: 'build' })
  assert.deepEqual(l.calls, ['pending'])
})

test('prepare: lookup errors propagate so the route fails closed', async () => {
  const l = lookups({ pending })
  l.accountOwner = async () => {
    throw new Error('rpc down')
  }
  await assert.rejects(decidePrepare(mine, l))
})
