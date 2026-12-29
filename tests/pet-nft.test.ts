/** Coin pets as NFTs: who may take one, one per coin, and a picture that follows the coin. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { existsSync, readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { Keypair, PublicKey, VersionedTransaction } from '@solana/web3.js'
import { bondingCurvePda } from '@pump-fun/pump-sdk'
import { CORE_PROGRAM_ID, assetIx, cosignMint, mintTx } from '../src/lib/core-nft'
import { createPetCollectionIx, petKeys, petMint } from '../src/lib/pet/pet-nft'
import { lookFile, parseLookFile, petNftGrid, petNftJson, placeOf } from '../src/lib/pet/pet-nft-art'
import type { PetStage } from '../src/lib/pet/sprite'
import { decodeTx } from '../src/lib/pump/cosign'
import { hasValidSignature } from '../src/lib/pump/verify-signature'
import { gridPng } from '../src/lib/png'
import { ogKeys } from '../src/lib/village/og-nft'

const TOKEN = 'c'.repeat(64)
const creator = Keypair.generate()
const COIN = Keypair.generate().publicKey.toBase58()
const SECRET = Buffer.from(Keypair.generate().secretKey).toString('base64')
const kv = new Map<string, unknown>()
let onCurve = creator.publicKey
let sold = 0.6
let complete = false
let rpcDown = false
let collectionMade = true
let minted = false
let sent: string[] = []

/** A pump.fun BondingCurve account, up to the creator. */
function curveData(): string {
  const b = Buffer.alloc(151)
  Buffer.from([23, 183, 248, 55, 96, 216, 172, 96]).copy(b)
  const start = 793_100_000_000_000
  const real = Math.round(start * (1 - sold))
  b.writeBigUInt64LE(BigInt(real + 279_900_000_000_000), 8)
  b.writeBigUInt64LE(BigInt(40_000_000_000), 16)
  b.writeBigUInt64LE(BigInt(real), 24)
  b.writeBigUInt64LE(BigInt(10_000_000_000), 32)
  b.writeBigUInt64LE(BigInt(1_000_000_000_000_000), 40)
  b[48] = complete ? 1 : 0
  onCurve.toBuffer().copy(b, 49)
  return b.toString('base64')
}
const account = (data: string, owner: string) => ({ data: [data, 'base64'], executable: false, lamports: 1, owner, rentEpoch: 0, space: 1 })
async function info(address: string) {
  const keys = (await petKeys(SECRET))!
  if (address === bondingCurvePda(new PublicKey(COIN)).toBase58()) return account(curveData(), '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P')
  if (address === keys.collection.publicKey.toBase58()) return collectionMade ? account('BQ==', CORE_PROGRAM_ID.toBase58()) : null
  if (address === (await keys.pet(COIN)).publicKey.toBase58()) return minted ? account('AQ==', CORE_PROGRAM_ID.toBase58()) : null
  return null
}
async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const context = { slot: 1 }
  if (rpcDown) throw new Error('rpc down')
  if (method === 'getLatestBlockhash') return { context, value: { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1000 } }
  if (method === 'simulateTransaction') return { context, value: { err: null, logs: [], accounts: null, unitsConsumed: 1, returnData: null } }
  if (method === 'getAccountInfo') return { context, value: await info(String(params[0])) }
  if (method === 'getMultipleAccounts') return { context, value: await Promise.all((params[0] as string[]).map(info)) }
  if (method === 'sendTransaction') { sent.push(String(params[0])); return '1'.repeat(64) }
  throw new Error(`unexpected rpc ${method}`)
}
function redis([name, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'set': kv.set(a[0], a[1]); return 'OK'
    case 'zrank': return null
    default: return 1
  }
}
const encoded = (v: unknown): unknown => (typeof v === 'string' && v !== 'OK' ? Buffer.from(v).toString('base64') : v)
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  const cmd = JSON.parse(String(init?.body))
  if (url.startsWith('https://rpc.test')) return Response.json({ jsonrpc: '2.0', id: cmd.id, result: await rpc(cmd.method, cmd.params) })
  if (!url.startsWith('https://redis.test')) throw new Error(`unexpected ${url}`)
  const many = url.endsWith('/pipeline') || url.endsWith('/multi-exec')
  return Response.json(many ? cmd.map((c: string[]) => ({ result: encoded(redis(c)) })) : { result: encoded(redis(cmd)) })
}) as typeof fetch
after(() => { globalThis.fetch = realFetch })
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'
process.env.HELIUS_RPC_URL = 'https://rpc.test'

const mirror = (contractAddress?: string) => JSON.stringify({ project: { name: 'Moss', memecoinBrief: { ticker: 'moss', contractAddress } } })
beforeEach(() => {
  kv.clear()
  kv.set(`petwallet:${TOKEN}`, creator.publicKey.toBase58())
  kv.set('subdomain:mirror:moss', mirror(COIN))
  kv.set('subdomain:mirror:egg', mirror())
  onCurve = creator.publicKey; sold = 0.6; complete = false; rpcDown = false; collectionMade = true; minted = false; sent = []
  process.env.OG_NFT_SECRET = SECRET
})
const headers = (cookie = `sb_pet_wallet=${TOKEN}`) => ({ cookie, 'cf-connecting-ip': '1.1.1.1' })
const params = (subdomain: string) => ({ params: Promise.resolve({ subdomain }) })
async function post(body: unknown, slug = 'moss', cookie?: string) {
  const { POST } = await import('../src/app/api/pet/[subdomain]/nft/route')
  const res = await POST(new NextRequest('https://solborn.xyz/x', { method: 'POST', body: JSON.stringify(body), headers: headers(cookie) }), params(slug))
  return { status: res.status, body: (await res.json()) as { txBase64?: string; signature?: string; error?: string } }
}
async function get(slug = 'moss', cookie?: string) {
  const { GET } = await import('../src/app/api/pet/[subdomain]/nft/route')
  return (await GET(new NextRequest('https://solborn.xyz/x', { headers: headers(cookie) }), params(slug))).json()
}
async function json(slug = 'moss') {
  const { GET } = await import('../src/app/api/nft/pet/[slug]/route')
  const res = await GET(new Request('https://solborn.xyz/x'), { params: Promise.resolve({ slug }) })
  return { status: res.status, body: (await res.json()) as { image: string; attributes: { trait_type: string; value: unknown }[] } }
}
const b64 = (tx: VersionedTransaction) => Buffer.from(tx.serialize()).toString('base64')

test('one pet per coin, and none of the hats move', async () => {
  const [a, b, hats] = [(await petKeys(SECRET))!, (await petKeys(SECRET))!, (await ogKeys(SECRET))!]
  const other = Keypair.generate().publicKey.toBase58()
  const at = async (k: typeof a, mint: string) => (await k.pet(mint)).publicKey.toBase58()
  assert.equal(await at(a, COIN), await at(b, COIN))
  assert.notEqual(await at(a, COIN), await at(a, other))
  assert.notEqual(a.collection.publicKey.toBase58(), hats.collection.publicKey.toBase58())
  assert.equal(await petKeys('nonsense'), null)
  assert.equal(createPetCollectionIx(a, creator.publicKey).keys[0].pubkey.toBase58(), a.collection.publicKey.toBase58())
})

test('the creator prepares, signs first, and we finish it', async () => {
  assert.equal((await get()).state, 'ready')
  const { body } = await post({ action: 'prepare' })
  const tx = decodeTx(body.txBase64!)!
  assert.ok(tx.signatures.every((s) => s.every((x) => x === 0)))
  tx.sign([creator])
  const r = await post({ action: 'send', txBase64: b64(tx) })
  assert.equal(r.status, 200)
  const done = decodeTx(sent[0])!
  const keys = (await petKeys(SECRET))!
  for (const k of [creator, keys.authority, await keys.pet(COIN)]) assert.ok(hasValidSignature(done, k.publicKey.toBase58()))
})

test('only the wallet on the coin’s own curve gets it', async () => {
  onCurve = Keypair.generate().publicKey
  assert.equal((await get()).state, 'not-yours')
  assert.deepEqual(await post({ action: 'prepare' }), { status: 403, body: { error: 'not-yours' } })
  assert.equal((await get('moss', '')).state, 'signed-out')
  assert.equal((await post({ action: 'prepare' }, 'moss', '')).status, 401)
  assert.equal((await get('egg')).state, 'not-launched')
  assert.equal((await get('nobody')).state, 'not-launched')
  assert.equal((await post({ action: 'prepare' }, 'Bad Slug!')).status, 404)
  assert.equal((await post({ action: 'burn' })).status, 400)
})

test('a signature for one coin’s pet is no use for another', async () => {
  const keys = (await petKeys(SECRET))!
  const me = creator.publicKey.toBase58()
  const coin = (mint: string, slug: string) => ({ mint, slug, ticker: 'MOSS', brought: false })
  const mine = await petMint(keys, coin(COIN, 'moss'))
  const tx = mintTx(mine, creator.publicKey, Keypair.generate().publicKey.toBase58())
  tx.sign([creator])
  const signed = b64(tx)
  assert.ok('tx' in cosignMint(mine, me, signed))
  for (const other of [await petMint(keys, coin(Keypair.generate().publicKey.toBase58(), 'moss')), await petMint(keys, coin(COIN, 'fern'))])
    assert.deepEqual(cosignMint(other, me, signed), { error: 'wallet-changed-tx' })
  assert.deepEqual(cosignMint(mine, Keypair.generate().publicKey.toBase58(), signed), { error: 'wallet-changed-tx' })
})

test('off without the secret or the collection, done once minted', async () => {
  collectionMade = false
  assert.equal((await get()).state, 'off')
  assert.equal((await post({ action: 'prepare' })).status, 503)
  collectionMade = true; minted = true
  const s = await get()
  assert.equal(s.state, 'minted')
  assert.equal(kv.get(`petnft:${COIN}`), s.address, 'the coin page can link to it')
  assert.deepEqual(await post({ action: 'prepare' }), { status: 409, body: { error: 'already-minted' } })
  delete process.env.OG_NFT_SECRET
  assert.equal((await get()).state, 'off')
})

test('the description follows the coin and survives a lost read', async () => {
  const stage = async () => (await json()).body.attributes.find((a) => a.trait_type === 'Stage')?.value
  const fresh = () => kv.delete(`coinstats:${COIN}`)
  sold = 0.1
  assert.equal(await stage(), 'Hatchling')
  fresh(); sold = 0.8
  assert.equal(await stage(), 'Grown')
  assert.equal((await json()).body.image, 'https://solborn.xyz/api/nft/pet/moss/4.png')
  fresh(); complete = true
  assert.equal(await stage(), 'Graduated')
  fresh(); rpcDown = true
  assert.equal(await stage(), 'Graduated', 'not back to a hatchling when Solana can’t be read')
  kv.delete('petnft:stage:moss')
  assert.equal((await json()).status, 503)
  assert.equal((await json('egg')).status, 404)
})

test('every look has its own picture', async () => {
  const looks = ([1, 2, 3, 4, 5] as PetStage[]).flatMap((stage) => [{ stage, beta: false }, { stage, beta: true }])
  assert.equal(new Set(looks.map((l) => JSON.stringify(petNftGrid('moss', l)))).size, 10)
  for (const l of looks) assert.deepEqual(parseLookFile(lookFile(l)), l)
  for (const bad of ['0.png', '6.png', '4c.png', '4.svg', '../4.png']) assert.equal(parseLookFile(bad), null)
  const { GET } = await import('../src/app/api/nft/pet/[slug]/[look]/route')
  const ask = (slug: string, look: string) => GET(new Request('https://solborn.xyz/x'), { params: Promise.resolve({ slug, look }) })
  assert.equal((await ask('moss', '4.png')).headers.get('content-type'), 'image/png')
  assert.equal((await ask('moss', '9.png')).status, 404)
  assert.equal((await ask('No Such', '4.png')).status, 404)
})

test('the PNG holds the grid it was given', () => {
  const grid = petNftGrid('moss', { stage: 5, beta: false })
  const png = gridPng(grid, 4)
  assert.equal(png.readUInt32BE(16), 128)
  const at = (type: string) => { const i = png.indexOf(type); return png.subarray(i + 4, i + 4 + png.readUInt32BE(i - 4)) }
  const [colors, raw] = [at('PLTE'), inflateSync(at('IDAT'))]
  grid.forEach((row, y) => row.forEach((c, x) => {
    const byte = raw[(y * 4 + 1) * 65 + 1 + x * 2]
    assert.equal(byte >> 4, byte & 15)
    assert.equal(`#${colors.subarray((byte & 15) * 3, (byte & 15) * 3 + 3).toString('hex')}`.toUpperCase(), c.toUpperCase())
  }))
})

test('names, places and files', () => {
  const one = petNftJson({ slug: 'moss', ticker: 'MOSS', stage: 2, beta: 7 })
  assert.equal(one.name, '$MOSS pet')
  assert.ok(one.image.endsWith('/moss/2b.png'))
  assert.deepEqual(one.attributes.at(-1), { trait_type: 'Beta pet', value: 7 })
  assert.equal(new Set(Array.from({ length: 192 }, (_, v) => placeOf(v).name)).size, 8)
  const collection = JSON.parse(readFileSync('public/nft/pets/collection.json', 'utf8')) as { image: string }
  assert.ok(existsSync(collection.image.replace('https://solborn.xyz', 'public')))
})

test('the pet is frozen in the collection it belongs to', async () => {
  const keys = (await petKeys(SECRET))!
  const ix = assetIx(await petMint(keys, { mint: COIN, slug: 'moss', ticker: 'MOSS', brought: false }), creator.publicKey)
  assert.equal(ix.keys[1].pubkey.toBase58(), keys.collection.publicKey.toBase58())
  // createV2, on-chain data, name, link, one plugin: PermanentFreezeDelegate { frozen: true }, no adapters.
  const uri = 'https://solborn.xyz/api/nft/pet/moss'
  assert.equal(ix.data.toString('latin1'), `\x14\x00\x09\0\0\0$MOSS pet${String.fromCharCode(uri.length)}\0\0\0${uri}\x01\x01\0\0\0\x05\x01\x00\x01\0\0\0\0`)
})
