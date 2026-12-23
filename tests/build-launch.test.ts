import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Connection, Keypair, SystemProgram } from '@solana/web3.js'
import { MAX_TX_BYTES, buildLaunchTransaction } from '@/lib/pump/build-launch'

const fakeConnection = {
  getLatestBlockhash: async () => ({
    blockhash: Keypair.generate().publicKey.toBase58(),
    lastValidBlockHeight: 1,
  }),
} as unknown as Connection

test('create-only deploy ends with the fee transfer and fits one transaction', async () => {
  const user = Keypair.generate().publicKey
  const treasury = Keypair.generate().publicKey
  const built = await buildLaunchTransaction({
    connection: fakeConnection,
    mint: Keypair.generate().publicKey,
    user,
    name: 'Top Frog',
    symbol: 'TOPFROG',
    uri: 'https://solborn.xyz/api/pump/metadata/topfrog',
    devBuySol: 0,
    fee: { treasury, lamports: 50_000_000 },
  })

  assert.equal(built.estimatedTokens, null)
  const msg = built.tx.message
  const keys = msg.staticAccountKeys
  const last = msg.compiledInstructions[msg.compiledInstructions.length - 1]
  assert.ok(keys[last.programIdIndex].equals(SystemProgram.programId))
  assert.ok(keys[last.accountKeyIndexes[1]].equals(treasury))
  assert.ok(keys[last.accountKeyIndexes[0]].equals(user), 'fee is paid by the user')
  assert.equal(Buffer.from(last.data).readBigUInt64LE(4), BigInt(50_000_000))
  assert.ok(keys[0].equals(user), 'user pays the network fee')

  const size = built.tx.serialize().length
  assert.ok(size <= MAX_TX_BYTES, `tx is ${size} bytes`)
})

test('refuses a zero fee', async () => {
  await assert.rejects(
    buildLaunchTransaction({
      connection: fakeConnection,
      mint: Keypair.generate().publicKey,
      user: Keypair.generate().publicKey,
      name: 'Top Frog',
      symbol: 'TOPFROG',
      uri: 'https://solborn.xyz/api/pump/metadata/topfrog',
      devBuySol: 0,
      fee: { treasury: Keypair.generate().publicKey, lamports: 0 },
    }),
    /invalid-fee/,
  )
})

test('a free launch has no transfer to anyone', async () => {
  const built = await buildLaunchTransaction({
    connection: fakeConnection,
    mint: Keypair.generate().publicKey,
    user: Keypair.generate().publicKey,
    name: 'Top Frog',
    symbol: 'TOPFROG',
    uri: 'https://solborn.xyz/api/pump/metadata/topfrog',
    devBuySol: 0,
    fee: null,
  })
  const msg = built.tx.message
  for (const ix of msg.compiledInstructions)
    assert.ok(!msg.staticAccountKeys[ix.programIdIndex].equals(SystemProgram.programId), 'no system transfer')
})
