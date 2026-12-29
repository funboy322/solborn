/** OG hats as NFTs: Metaplex's bytes, one address per number, and signatures only on our own mint. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { existsSync, readFileSync } from 'node:fs'
import { CORE_PROGRAM_ID, cosignHat, createCollectionIx, createHatIx, hatTx, ogKeys, type OgKeys } from '../src/lib/village/og-nft'
import { contrast, inkOn } from '../src/lib/village/og-draw'
import { OG_PETS } from '../src/lib/village/og-set'
import { LIGHTHOUSE_PROGRAM_ID, decodeTx } from '../src/lib/pump/cosign'
import { hasValidSignature } from '../src/lib/pump/verify-signature'

const TOKEN = 'b'.repeat(64)
const owner = Keypair.generate()
const kv = new Map<string, string>()
let number: string | null = '3'
let minted = false
let simErr: unknown = null
let sent: string[] = []

function redis([name, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'hget': return a[0] === 'og:wallets' && a[1] === owner.publicKey.toBase58() ? number : null
    default: return 1
  }
}
function rpc(method: string, params: unknown[]): unknown {
  const context = { slot: 1 }
  if (method === 'getLatestBlockhash') return { context, value: { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1000 } }
  if (method === 'simulateTransaction') return { context, value: { err: simErr, logs: [], accounts: null, unitsConsumed: 1, returnData: null } }
  if (method === 'getAccountInfo')
    return { context, value: minted ? { data: ['AQ==', 'base64'], executable: false, lamports: 1, owner: CORE_PROGRAM_ID.toBase58(), rentEpoch: 0 } : null }
  if (method === 'sendTransaction') { sent.push(String(params[0])); return '1'.repeat(64) }
  throw new Error(`unexpected rpc ${method}`)
}
const encoded = (v: unknown): unknown => (typeof v === 'string' && v !== 'OK' ? Buffer.from(v).toString('base64') : v)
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

const SECRET = Buffer.from(Keypair.generate().secretKey).toString('base64')
beforeEach(() => {
  kv.clear()
  kv.set(`petwallet:${TOKEN}`, owner.publicKey.toBase58())
  number = '3'; minted = false; simErr = null; sent = []
  process.env.OG_NFT_SECRET = SECRET
})
const headers = (cookie = `sb_pet_wallet=${TOKEN}`) => ({ cookie, 'cf-connecting-ip': '1.1.1.1' })
async function post(body: unknown, cookie?: string) {
  const { POST } = await import('../src/app/api/village/og/nft/route')
  const res = await POST(new NextRequest('https://solborn.xyz/api/village/og/nft', { method: 'POST', body: JSON.stringify(body), headers: headers(cookie) }))
  return { status: res.status, body: (await res.json()) as { txBase64?: string; signature?: string; error?: string } }
}
async function get(cookie?: string) {
  const { GET } = await import('../src/app/api/village/og/nft/route')
  return (await GET(new NextRequest('https://solborn.xyz/api/village/og/nft', { headers: headers(cookie) }))).json()
}
const b64 = (tx: VersionedTransaction) => Buffer.from(tx.serialize()).toString('base64')
const plain = (ix: TransactionInstruction) => ({
  keys: ix.keys.map((k) => [k.pubkey.toBase58(), k.isSigner, k.isWritable]),
  data: ix.data.toString('hex'),
})

test('the instructions are byte for byte what mpl-core 1.10 makes', () => {
  const k = (i: number) => Keypair.fromSeed(new Uint8Array(32).fill(i))
  const keys: OgKeys = { authority: k(1), collection: k(2), hat: () => k(3) }
  assert.deepEqual(plain(createCollectionIx(keys, k(4).publicKey)), {
    keys: [
      ['9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu', true, true],
      ['AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9', false, false],
      ['EdmxWPmx2WH6WgFfTdu9xfkYf3k1g5wD1zccTVySEEh1', true, true],
      ['11111111111111111111111111111111', false, false],
    ],
    data: '150f000000536f6c426f726e204f4720486174732a00000068747470733a2f2f736f6c626f726e2e78797a2f6e66742f6f672f636f6c6c656374696f6e2e6a736f6e01010000000a010a000000010f000000536f6c426f726e204f472048617473012a00000068747470733a2f2f736f6c626f726e2e78797a2f6e66742f6f672f636f6c6c656374696f6e2e6a736f6e000100000000',
  })
  assert.deepEqual(plain(createHatIx(keys, 3, k(4).publicKey)), {
    keys: [
      ['GyGKxMyg1p9SsHfm15MkNUu1u9TN2JtTspcdmrtGUdse', true, true],
      ['9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu', false, true],
      ['AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9', true, false],
      ['EdmxWPmx2WH6WgFfTdu9xfkYf3k1g5wD1zccTVySEEh1', true, true],
      ['EdmxWPmx2WH6WgFfTdu9xfkYf3k1g5wD1zccTVySEEh1', false, false],
      ['CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d', false, false],
      ['11111111111111111111111111111111', false, false],
      ['CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d', false, false],
    ],
    data: '140011000000536f6c426f726e204f47204861742023332100000068747470733a2f2f736f6c626f726e2e78797a2f6e66742f6f672f332e6a736f6e01020000000501000903000000000100000000',
  })
})

test('every number has one address, and only ten exist', async () => {
  const [a, b] = [(await ogKeys(SECRET))!, (await ogKeys(SECRET))!]
  const all = Array.from({ length: 10 }, (_, i) => a.hat(i + 1).publicKey.toBase58())
  assert.equal(new Set([...all, a.collection.publicKey.toBase58(), a.authority.publicKey.toBase58()]).size, 12)
  assert.deepEqual(all, Array.from({ length: 10 }, (_, i) => b.hat(i + 1).publicKey.toBase58()))
  for (const n of [0, 11, 1.5, NaN]) assert.throws(() => a.hat(n))
  assert.equal(await ogKeys('nonsense'), null)
  assert.equal(await ogKeys(''), null)
})

test('each NFT points at files that exist', () => {
  for (const f of ['collection', ...Array.from({ length: 10 }, (_, i) => String(i + 1))]) {
    const json = JSON.parse(readFileSync(`public/nft/og/${f}.json`, 'utf8')) as { image: string }
    assert.equal(json.image, `https://solborn.xyz/nft/og/${f}.png`)
    assert.ok(existsSync(`public/nft/og/${f}.png`))
  }
})

test('prepared unsigned, signed by the wallet, then finished and sent', async () => {
  const { body } = await post({ action: 'prepare' })
  const tx = decodeTx(body.txBase64!)!
  assert.ok(tx.signatures.every((s) => s.every((x) => x === 0)), 'the wallet must be first to sign')
  assert.equal(tx.message.staticAccountKeys[0].toBase58(), owner.publicKey.toBase58(), 'the owner pays')
  tx.sign([owner])
  const r = await post({ action: 'send', txBase64: b64(tx) })
  assert.equal(r.status, 200)
  assert.ok(r.body.signature)
  const done = decodeTx(sent[0])!
  const keys = (await ogKeys(SECRET))!
  for (const k of [owner, keys.authority, keys.hat(3)]) assert.ok(hasValidSignature(done, k.publicKey.toBase58()))
})

test('our keys sign nothing but this mint', async () => {
  const keys = (await ogKeys(SECRET))!
  const me = owner.publicKey
  const hash = Keypair.generate().publicKey.toBase58()
  const make = (instructions: TransactionInstruction[], payer = owner) => {
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: hash, instructions }).compileToV0Message())
    tx.sign([payer])
    return b64(tx)
  }
  const cosign = (tx: string, n = 3, who = me) => {
    const r = cosignHat(keys, n, who.toBase58(), tx)
    return 'error' in r ? r.error : 'signed'
  }
  const ours = TransactionMessage.decompile(hatTx(keys, 3, me, hash).message).instructions
  const steal = SystemProgram.transfer({ fromPubkey: keys.authority.publicKey, toPubkey: me, lamports: 1 })
  const lighthouse = new TransactionInstruction({ programId: new PublicKey(LIGHTHOUSE_PROGRAM_ID), keys: [], data: Buffer.from([1]) })
  assert.equal(cosign(make(ours)), 'signed')
  assert.equal(cosign(make([...ours, lighthouse])), 'signed', 'a wallet may add its safety check')
  assert.equal(cosign(make([...ours, steal])), 'wallet-changed-tx')
  assert.equal(cosign(make([steal])), 'wallet-changed-tx')
  assert.equal(cosign(make([...ours, createHatIx(keys, 4, me)])), 'wallet-changed-tx', 'no second hat')
  assert.equal(cosign(make(ours), 4), 'wallet-changed-tx', 'no other number')
  assert.equal(cosign(make(ours), 3, Keypair.generate().publicKey), 'wallet-changed-tx', 'no other wallet')
  assert.equal(cosign(b64(hatTx(keys, 3, me, hash))), 'wallet-not-signed')
  assert.equal(cosign('AAAA'), 'bad-transaction')
})

test('who may mint', async () => {
  assert.deepEqual(await post({ action: 'prepare' }, ''), { status: 401, body: { error: 'signed-out' } })
  number = null
  assert.deepEqual(await post({ action: 'prepare' }), { status: 403, body: { error: 'no-number' } })
  number = '3'; minted = true
  assert.deepEqual(await post({ action: 'prepare' }), { status: 409, body: { error: 'already-minted' } })
  minted = false; simErr = 'AccountNotFound'
  assert.deepEqual(await post({ action: 'prepare' }), { status: 422, body: { error: 'not-enough-sol' } })
  assert.equal((await post({ action: 'burn' })).body.error, 'bad-request')
  delete process.env.OG_NFT_SECRET
  assert.equal((await post({ action: 'prepare' })).body.error, 'off')
})

test('what the page is told', async () => {
  const address = (await ogKeys(SECRET))!.hat(3).publicKey.toBase58()
  const mine = { number: 3, wallet: owner.publicKey.toBase58(), address }
  assert.deepEqual(await get(), { state: 'ready', ...mine })
  minted = true
  assert.deepEqual(await get(), { state: 'minted', ...mine })
  assert.deepEqual(await get(''), { state: 'signed-out' })
  number = null
  assert.deepEqual(await get(), { state: 'no-number' })
  delete process.env.OG_NFT_SECRET
  assert.deepEqual(await get(), { state: 'off' })
})

test('the ten are all different, and the NFT files say what the page says', () => {
  assert.equal(OG_PETS.length, 10)
  for (const key of ['name', 'coat', 'sky', 'carries'] as const) assert.equal(new Set(OG_PETS.map((p) => p[key])).size, 10, key)
  const pictures = OG_PETS.map((pet, i) => {
    const json = JSON.parse(readFileSync(`public/nft/og/${i + 1}.json`, 'utf8')) as { attributes: { trait_type: string; value: unknown }[] }
    const trait = (t: string) => json.attributes.find((a) => a.trait_type === t)?.value
    assert.deepEqual([trait('Number'), trait('Name'), trait('Coat'), trait('Carries')], [i + 1, pet.name, pet.coatName, pet.carries])
    return readFileSync(`public/nft/og/${i + 1}.png`).toString('base64')
  })
  assert.equal(new Set(pictures).size, 10)
})

test('the words on /hats can be read on every pet', () => {
  for (const pet of OG_PETS) for (const c of [pet.sky, pet.ground]) assert.ok(contrast(inkOn(pet), c) >= 4.5, `${pet.name} ${c} ${contrast(inkOn(pet), c).toFixed(2)}`)
})
