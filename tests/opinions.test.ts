/** Holders' opinions: only a wallet that holds the coin may write, and the page shows what it holds now. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { NextRequest } from 'next/server'
import { PublicKey } from '@solana/web3.js'
import { shareOf } from '@/lib/check'
import { OPINIONS_MAX, cleanOpinion, holdLine, opinionMessage, sortOpinions, type Opinion } from '@/lib/opinions'

const MINT = '3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump'
const TOKEN = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const SUPPLY = BigInt(1_000_000_000_000_000)
const NOW = Date.UTC(2026, 11, 31, 12)
const DAY = 86_400_000

function makeWallet() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const address = new PublicKey(Buffer.from(publicKey.export({ format: 'jwk' }).x as string, 'base64url')).toBase58()
  return { address, sign: (text: string) => sign(null, Buffer.from(text), privateKey).toString('base64') }
}
const dev = makeWallet()
const holder = makeWallet()
const tokenAccount = makeWallet().address

const o = (over: Partial<Opinion> = {}): Opinion => ({ text: 'hi', by: 'a', at: NOW, pct: 0.42, since: NOW - 12 * DAY, now: 0.42, ...over })

test('the line under an opinion says what the wallet holds, and never more than is known', () => {
  assert.equal(holdLine(o(), NOW), 'holds 0.42%, first got it 12 days ago')
  assert.equal(holdLine(o({ now: 0.1 }), NOW), 'held 0.42% when writing, holds 0.1% now, first got it 12 days ago')
  assert.equal(holdLine(o({ now: 0, since: null }), NOW), 'held 0.42% when writing, has sold or moved all of it')
  assert.equal(holdLine(o({ now: null, since: null }), NOW), 'held 0.42% when writing')
})

test('people who still hold come first', () => {
  const list = sortOpinions([o({ by: 'sold', now: 0, at: 9 }), o({ by: 'old', at: 1 }), o({ by: 'new', at: 5 })])
  assert.deepEqual(list.map((x) => x.by), ['new', 'old', 'sold'])
})

test('harsh is fine, links, markup and slurs are not', () => {
  assert.deepEqual(cleanOpinion('the chart is garbage and i am down 90%'), { note: 'the chart is garbage and i am down 90%' })
  assert.deepEqual(cleanOpinion('join t.me/pump'), { error: 'note-link' })
  assert.deepEqual(cleanOpinion('dev is a f4ggot'), { error: 'opinion-slur' })
  assert.deepEqual(cleanOpinion('niggling doubts, spicy chart, chinked armor'), { note: 'niggling doubts, spicy chart, chinked armor' })
})

test('a tiny holding does not read as none', () => {
  assert.equal(shareOf(BigInt(50_000_000_000), SUPPLY), 0.005)
  assert.ok(shareOf(BigInt(1), SUPPLY) > 0)
  assert.equal(shareOf(BigInt(0), SUPPLY), 0)
})

/* ---------- the route, with Redis and Solana in memory ---------- */

const kv = new Map<string, unknown>()
const hash = (k: string) => {
  if (!kv.has(k)) kv.set(k, new Map<string, string>())
  return kv.get(k) as Map<string, string>
}
function redis([name, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'set': return a.some((x) => String(x).toLowerCase() === 'nx') && kv.has(a[0]) ? null : (kv.set(a[0], a[1]), 'OK')
    case 'incr': kv.set(a[0], Number(kv.get(a[0]) ?? 0) + 1); return kv.get(a[0])
    case 'del': return kv.delete(a[0]) ? 1 : 0
    case 'hset': hash(a[0]).set(a[1], a[2]); return 1
    case 'hdel': return hash(a[0]).delete(a[1]) ? 1 : 0
    case 'hgetall': return [...hash(a[0])].flat()
    case 'sismember': return kv.get(a[0]) === a[1] ? 1 : 0
    case 'lrange': return []
    default: return 1
  }
}

let amount = BigInt(0)
let solanaDown = false
function account(size: number, at: number, value: bigint) {
  const data = Buffer.alloc(size)
  data.writeBigUInt64LE(value, at)
  return { data: [data.toString('base64'), 'base64'], executable: false, lamports: 1, owner: TOKEN, rentEpoch: 0, space: size }
}
function solana(method: string, params: unknown[]): unknown {
  const ctx = (value: unknown) => ({ context: { slot: 1 }, value })
  const mint = account(82, 36, SUPPLY)
  if (method === 'getAccountInfo') return ctx(mint)
  if (method === 'getTokenAccountsByOwner') return ctx(amount > BigInt(0) ? [{ pubkey: tokenAccount, account: account(165, 64, amount) }] : [])
  if (method === 'getSignaturesForAddress') return [3, 12].map((d) => ({ signature: 's', slot: 1, err: null, memo: null, blockTime: Math.floor(Date.now() / 1000) - d * 86_400 }))
  if (method === 'getMultipleAccounts') return ctx((params[0] as string[]).map((_, i) => (i === 0 ? mint : amount > BigInt(0) ? account(165, 64, amount) : null)))
  throw new Error(`unexpected ${method}`)
}

const realFetch = globalThis.fetch
const env = { url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN }
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  const body = JSON.parse(String(init?.body))
  if (!url.startsWith('https://redis.test')) {
    if (solanaDown) return new Response('down', { status: 500 })
    return Response.json({ jsonrpc: '2.0', id: body.id, result: solana(body.method, body.params) })
  }
  const enc = (v: unknown): unknown => (Array.isArray(v) ? v.map(enc) : typeof v === 'string' && v !== 'OK' ? Buffer.from(v).toString('base64') : v)
  const one = (c: string[]) => ({ result: enc(redis(c)) })
  return Response.json(Array.isArray(body[0]) ? body.map(one) : one(body))
}) as typeof fetch
after(() => {
  globalThis.fetch = realFetch
  process.env.UPSTASH_REDIS_REST_URL = env.url
  process.env.UPSTASH_REDIS_REST_TOKEN = env.token
})
beforeEach(() => {
  kv.clear()
  kv.set(`check:report2:${MINT}`, JSON.stringify({ mint: MINT, name: 'SolBorn', ticker: 'SBORN', dev: dev.address }))
  amount = SUPPLY / BigInt(1000)
  solanaDown = false
})

async function send(who: typeof dev, text: string | null, over: Record<string, unknown> = {}, signed = text) {
  const { POST } = await import('@/app/api/check/opinions/route')
  const issuedAt = (over.issuedAt as number | undefined) ?? Date.now()
  const signature = who.sign(opinionMessage(MINT, who.address, signed, issuedAt))
  const res = await POST(new NextRequest('https://solborn.xyz/api/check/opinions', { method: 'POST', body: JSON.stringify({ mint: MINT, wallet: who.address, text, issuedAt, signature, ...over }) }))
  return { status: res.status, body: (await res.json()) as { error?: string; opinions?: Opinion[] } }
}
async function read(): Promise<Opinion[]> {
  const { GET } = await import('@/app/api/check/opinions/route')
  return (await (await GET(new NextRequest(`https://solborn.xyz/api/check/opinions?mint=${MINT}`))).json()).opinions
}

test('a holder writes, the full address stays off the page, and selling shows', async () => {
  const r = await send(holder, 'i like the village')
  assert.equal(r.status, 200)
  const [seen] = await read()
  assert.equal(seen.text, 'i like the village')
  assert.deepEqual([seen.pct, seen.now], [0.1, 0.1])
  assert.equal(Math.round((Date.now() - seen.since!) / DAY), 12)
  assert.ok(!JSON.stringify(await read()).includes(holder.address))
  amount = BigInt(0)
  kv.delete(`check:held:${MINT}`)
  assert.equal((await read())[0].now, 0)
  solanaDown = true
  kv.delete(`check:held:${MINT}`)
  assert.equal((await read())[0].now, null)
})

test('one line per wallet, and it can be taken back', async () => {
  await send(holder, 'first words')
  assert.deepEqual((await send(holder, 'second words')).body.opinions?.map((x) => x.text), ['second words'])
  assert.deepEqual((await send(holder, null)).body.opinions, [])
})

test('turned away: no coins, dust, the dev, changed words, a repeat, a muted wallet, no Solana', async () => {
  assert.equal((await send(dev, 'great coin')).body.error, 'opinion-dev')
  assert.equal((await send(holder, 'great coin', {}, 'bad coin')).body.error, 'auth-invalid')
  assert.equal((await send(holder, 'great coin', { wallet: dev.address })).body.error, 'auth-invalid')
  assert.equal((await send(holder, null, {}, 'great coin')).body.error, 'auth-invalid')
  amount = BigInt(1_000)
  assert.equal((await send(holder, 'great coin')).body.error, 'opinion-holder')
  amount = BigInt(0)
  assert.equal((await send(holder, 'great coin')).body.error, 'opinion-holder')
  solanaDown = true
  assert.equal((await send(holder, 'great coin')).body.error, 'rpc-error')
  solanaDown = false
  amount = SUPPLY / BigInt(1000)
  const issuedAt = Date.now()
  assert.equal((await send(holder, 'great coin', { issuedAt })).status, 200)
  assert.equal((await send(holder, 'great coin', { issuedAt })).body.error, 'opinion-sent')
  kv.set('check:muted', holder.address)
  assert.equal((await send(holder, 'great coin!')).body.error, 'opinion-muted')
})

test('a full page makes room only for a bigger holder', async () => {
  for (let i = 0; i < OPINIONS_MAX; i++) hash(`check:said:${MINT}`).set(makeWallet().address, JSON.stringify({ text: `n${i}`, at: i, pct: i === 7 ? 0.05 : 0.5, since: null, account: tokenAccount }))
  amount = SUPPLY / BigInt(10_000)
  assert.equal((await send(holder, 'let me in')).body.error, 'opinions-full')
  amount = SUPPLY / BigInt(1000)
  const r = await send(holder, 'let me in now')
  assert.equal(r.body.opinions?.length, OPINIONS_MAX)
  assert.ok(!r.body.opinions?.some((x) => x.text === 'n7'))
})
