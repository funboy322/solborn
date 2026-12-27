/** A launch end to end through the real routes: built unsigned, signed by the wallet, then by the mint. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import {
  AddressLookupTableAccount, ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction,
} from '@solana/web3.js'
import { ed25519 } from '@noble/curves/ed25519'
import { LIGHTHOUSE_PROGRAM_ID, decodeTx, isSameLaunch, simulationError } from '../src/lib/pump/cosign'
import { hasValidSignature } from '../src/lib/pump/verify-signature'
import { signSubdomainAuth } from '../src/lib/subdomain-auth'

const user = Keypair.generate()
const SLUG = 'topfrog'
const kv = new Map<string, string>()
let simErr: unknown = null
const landed = new Set<string>()

function redis([name, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'getdel': { const v = kv.get(a[0]) ?? null; kv.delete(a[0]); return v }
    case 'set':
      if (a.some((x) => String(x).toLowerCase() === 'nx') && kv.has(a[0])) return null
      kv.set(a[0], String(a[1])); return 'OK'
    case 'incr': kv.set(a[0], String(Number(kv.get(a[0]) ?? 0) + 1)); return Number(kv.get(a[0]))
    case 'eval': {
      const [script, n, ...rest] = a
      const keys = rest.slice(0, Number(n)), args = rest.slice(Number(n))
      if (kv.get(keys[0]) !== args[0]) return 0
      if (script.includes('"DEL"')) kv.delete(keys[0])
      else kv.set(keys[1], args[1])
      return 1
    }
    default: return 1
  }
}
function rpc(method: string, params: unknown[]): unknown {
  const context = { slot: 1 }
  if (method === 'getLatestBlockhash') return { context, value: { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1000 } }
  if (method === 'getBlockHeight') return 900
  if (method === 'simulateTransaction') return { context, value: { err: simErr, logs: [], accounts: null, unitsConsumed: 1, returnData: null } }
  if (method === 'getAccountInfo')
    return { context, value: landed.has(String(params[0])) ? { data: ['', 'base64'], executable: false, lamports: 1, owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', rentEpoch: 0 } : null }
  throw new Error(`unexpected rpc ${method}`)
}
const encoded = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(encoded) : typeof v === 'string' && v !== 'OK' ? Buffer.from(v).toString('base64') : v
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  const cmd = JSON.parse(String(init?.body))
  if (url.startsWith('https://rpc.test')) return Response.json({ jsonrpc: '2.0', id: cmd.id, result: rpc(cmd.method, cmd.params) })
  if (!url.startsWith('https://redis.test')) throw new Error(`unexpected ${url}`)
  const many = url.endsWith('/pipeline') || url.endsWith('/multi-exec')
  return Response.json(many ? cmd.map((c: string[]) => ({ result: encoded(redis(c)) })) : { result: encoded(redis(cmd)) })
}) as typeof fetch
after(() => { globalThis.fetch = realFetch })
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'
process.env.HELIUS_RPC_URL = 'https://rpc.test'

beforeEach(() => {
  kv.clear(); landed.clear(); simErr = null
  kv.set(`subdomain:owner:${SLUG}`, user.publicKey.toBase58())
  kv.set(`subdomain:mirror:${SLUG}`, JSON.stringify({ project: { name: 'Top Frog', memecoinBrief: { ticker: 'TOPFROG' } } }))
})

const request = (path: string, body: unknown) =>
  new NextRequest(`https://solborn.xyz${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'cf-connecting-ip': '1.1.1.1' } })
type Answer = { status: number; body: { error?: string; txBase64: string; mintPubkey: string } }
async function prepare(): Promise<Answer> {
  const { POST } = await import('../src/app/api/pump/prepare-create/route')
  const signMessage = async (m: Uint8Array) => ed25519.sign(m, user.secretKey.slice(0, 32))
  const auth = await signSubdomainAuth({ walletAddress: user.publicKey.toBase58(), signMessage }, 'sync', SLUG)
  const res = await POST(request('/api/pump/prepare-create', { subdomain: SLUG, userPubkey: user.publicKey.toBase58(), devBuySol: 0, auth }))
  return { status: res.status, body: await res.json() }
}
async function cosign(tx: VersionedTransaction): Promise<Answer> {
  const { POST } = await import('../src/app/api/pump/cosign/route')
  const res = await POST(request('/api/pump/cosign', { subdomain: SLUG, txBase64: Buffer.from(tx.serialize()).toString('base64') }))
  return { status: res.status, body: await res.json() }
}
/** Rebuild a transaction with changed instructions, as a wallet or an attacker would. */
function edit(tx: VersionedTransaction, change: (ix: TransactionInstruction[]) => TransactionInstruction[], blockhash?: string) {
  const m = TransactionMessage.decompile(tx.message)
  m.instructions = change(m.instructions)
  if (blockhash) m.recentBlockhash = blockhash
  return new VersionedTransaction(m.compileToV0Message())
}
const signed = (tx: VersionedTransaction, by = user) => { tx.sign([by]); return tx }
const guard = () => new TransactionInstruction({ programId: new PublicKey(LIGHTHOUSE_PROGRAM_ID), keys: [{ pubkey: user.publicKey, isSigner: false, isWritable: false }], data: Buffer.from([1, 2]) })
const pay = () => SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 5 })

test('the wallet gets an unsigned transaction and signs first; the mint signs after', async () => {
  const p = await prepare()
  assert.equal(p.status, 200)
  const tx = decodeTx(p.body.txBase64)!
  assert.equal(tx.message.header.numRequiredSignatures, 2)
  assert.ok(tx.signatures.every((s) => s.every((b) => b === 0)), 'nobody has signed yet')
  const c = await cosign(signed(tx))
  assert.equal(c.status, 200)
  const done = decodeTx(c.body.txBase64)!
  assert.ok(hasValidSignature(done, user.publicKey.toBase58()))
  assert.ok(hasValidSignature(done, p.body.mintPubkey))
  assert.equal(kv.has(`subdomain:launch-key:${SLUG}`), false, 'the mint key is gone')
})

test('safety checks and fee settings the wallet added are signed too', async () => {
  const p = await prepare()
  const tx = edit(decodeTx(p.body.txBase64)!, (ix) => [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 5 }), guard(), ...ix, guard()])
  const c = await cosign(signed(tx))
  assert.equal(c.status, 200)
  assert.ok(hasValidSignature(decodeTx(c.body.txBase64)!, p.body.mintPubkey))
})

test('a transaction that does something else is refused and the key stays', async () => {
  const p = await prepare()
  const tx = () => decodeTx(p.body.txBase64)!
  for (const [why, bad] of Object.entries({
    'extra payment': edit(tx(), (ix) => [...ix, pay()]),
    'changed data': edit(tx(), ([a, ...rest]) => [new TransactionInstruction({ ...a, data: Buffer.concat([a.data, Buffer.from([1])]) }), ...rest]),
    'instruction twice': edit(tx(), (ix) => [...ix, ...ix]),
    'other blockhash': edit(tx(), (ix) => ix, Keypair.generate().publicKey.toBase58()),
  })) assert.equal((await cosign(signed(bad))).body.error, 'wallet-changed-tx', why)
  assert.equal((await cosign(tx())).body.error, 'wallet-not-signed')
  assert.equal((await cosign(signed(tx()))).status, 200, 'the honest one still works')
})

test('a removed instruction and a hidden lookup table are not the same launch', () => {
  const build = (ix: TransactionInstruction[], tables: AddressLookupTableAccount[] = []) =>
    new TransactionMessage({ payerKey: user.publicKey, recentBlockhash: '11111111111111111111111111111111', instructions: ix }).compileToV0Message(tables)
  const [a, b] = [pay(), pay()]
  assert.equal(isSameLaunch(build([a, b]), build([a, b])), true)
  assert.equal(isSameLaunch(build([a, b]), build([a])), false)
  assert.equal(isSameLaunch(build([a, b]), build([b, a])), false)
  const table = new AddressLookupTableAccount({
    key: Keypair.generate().publicKey,
    state: { deactivationSlot: BigInt('18446744073709551615'), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: [a.keys[1].pubkey] },
  })
  assert.equal(isSameLaunch(build([a, b]), build([a, b], [table])), false)
})

test('the mint signs once: a lost answer repeats, another version gets nothing', async () => {
  const p = await prepare()
  const tx = signed(decodeTx(p.body.txBase64)!)
  const first = await cosign(tx)
  assert.deepEqual(await cosign(tx), first)
  const other = signed(edit(decodeTx(p.body.txBase64)!, (ix) => [guard(), ...ix]))
  assert.deepEqual([(await cosign(other)).status, (await cosign(other)).body.error], [410, 'launch-expired'])
})

test('declined in the wallet: try again at once, and the first one can never land', async () => {
  const first = await prepare()
  const second = await prepare()
  assert.equal(second.status, 200)
  assert.notEqual(second.body.mintPubkey, first.body.mintPubkey)
  assert.equal((await cosign(signed(decodeTx(first.body.txBase64)!))).body.error, 'wallet-changed-tx')
  assert.equal((await cosign(signed(decodeTx(second.body.txBase64)!))).status, 200)
})

test('signed but not landed yet: a second launch still waits, then sees the first', async () => {
  const p = await prepare()
  await cosign(signed(decodeTx(p.body.txBase64)!))
  assert.equal((await prepare()).body.error, 'deploy-pending')
  landed.add(p.body.mintPubkey)
  assert.equal((await prepare()).body.error, 'already-deployed')
})

test('a launch that would fail is stopped before the wallet asks, and blocks nothing', async () => {
  simErr = { InstructionError: [0, { Custom: 1 }] }
  assert.deepEqual([(await prepare()).status, (await prepare()).body.error], [422, 'would-fail'])
  simErr = null
  assert.equal((await prepare()).status, 200)
  assert.equal(simulationError({ InstructionError: [0, { Custom: 1 }] }, ['Transfer: insufficient lamports 1, need 2']), 'not-enough-sol')
  assert.equal(simulationError('AccountNotFound', null), 'not-enough-sol')
})
