import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, SystemProgram } from '@solana/web3.js'
import {
  BETA_FREE_LAUNCHES,
  LAUNCH_FEE_SOL,
  buildFeeInstruction,
  chargedFeeLamports,
  getTreasury,
  launchFeeLamports,
  launchFeeSol,
} from '@/lib/launch-fee'

test('full fee is 0.05 SOL', () => {
  assert.equal(LAUNCH_FEE_SOL, 0.05)
  assert.equal(launchFeeLamports(false), 50_000_000)
  assert.equal(launchFeeSol(false), 0.05)
})

test('holders pay half', () => {
  assert.equal(launchFeeLamports(true), 25_000_000)
  assert.equal(launchFeeSol(true), 0.025)
})

test('beta launches charge nothing, otherwise the fee applies', () => {
  assert.equal(chargedFeeLamports(false), BETA_FREE_LAUNCHES ? 0 : 50_000_000)
  assert.equal(chargedFeeLamports(true), BETA_FREE_LAUNCHES ? 0 : 25_000_000)
})

test('treasury comes from SOLBORN_TREASURY_ADDRESS', () => {
  const key = Keypair.generate().publicKey
  delete process.env.SOLBORN_TREASURY_ADDRESS
  assert.equal(getTreasury(), null)
  process.env.SOLBORN_TREASURY_ADDRESS = 'not-a-key'
  assert.equal(getTreasury(), null)
  process.env.SOLBORN_TREASURY_ADDRESS = ` ${key.toBase58()} `
  assert.equal(getTreasury()?.toBase58(), key.toBase58())
  delete process.env.SOLBORN_TREASURY_ADDRESS
})

test('fee instruction is a system transfer from user to treasury', () => {
  const user = Keypair.generate().publicKey
  const treasury = Keypair.generate().publicKey
  const ix = buildFeeInstruction(user, treasury, 50_000_000)
  assert.ok(ix.programId.equals(SystemProgram.programId))
  assert.ok(ix.keys[0].pubkey.equals(user))
  assert.equal(ix.keys[0].isSigner, true)
  assert.ok(ix.keys[1].pubkey.equals(treasury))
  // SystemProgram transfer data: u32 instruction index (2) + u64 lamports, little endian.
  assert.equal(ix.data.readUInt32LE(0), 2)
  assert.equal(ix.data.readBigUInt64LE(4), BigInt(50_000_000))
})
