import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Keypair,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { hasValidSignature } from '@/lib/pump/verify-signature'

const BLOCKHASH = '11111111111111111111111111111111'

function launchLike(lamports = 1_000) {
  const payer = Keypair.generate()
  const mint = Keypair.generate()
  const ix = SystemProgram.createAccount({
    fromPubkey: payer.publicKey,
    newAccountPubkey: mint.publicKey,
    lamports,
    space: 82,
    programId: SystemProgram.programId,
  })
  const message = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash: BLOCKHASH,
    instructions: [ix],
  }).compileToV0Message()
  return { payer, mint, tx: new VersionedTransaction(message) }
}

test('a real mint signature verifies, also after the wallet adds its own', () => {
  const { payer, mint, tx } = launchLike()
  tx.sign([mint])
  assert.equal(hasValidSignature(tx, mint.publicKey.toBase58()), true)
  tx.sign([payer])
  assert.equal(hasValidSignature(tx, mint.publicKey.toBase58()), true)
})

test('a missing mint signature fails', () => {
  const { payer, mint, tx } = launchLike()
  tx.sign([payer])
  assert.equal(hasValidSignature(tx, mint.publicKey.toBase58()), false)
})

test('a changed message fails even though the slot is filled', () => {
  const { mint, tx } = launchLike(1_000)
  tx.sign([mint])
  const other = launchLike(2_000)
  // Same signature bytes on a different message: what a wallet edit looks like.
  const tampered = new VersionedTransaction(other.tx.message, [...tx.signatures])
  assert.equal(hasValidSignature(tampered, mint.publicKey.toBase58()), false)
})

test('an account that is not a required signer fails', () => {
  const { mint, tx } = launchLike()
  tx.sign([mint])
  assert.equal(hasValidSignature(tx, Keypair.generate().publicKey.toBase58()), false)
})
