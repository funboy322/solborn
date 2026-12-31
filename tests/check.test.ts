/** The dev check: sales, locks and notes are read right, and a check-in only counts from the creator wallet. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { NextRequest } from 'next/server'
import { PublicKey } from '@solana/web3.js'
import {
  JUPITER_LOCK,
  checkPost,
  checkinMessage,
  cleanNote,
  devMoves,
  devState,
  finishLocks,
  lastSignedAt,
  lockLine,
  pctText,
  stateLine,
  type CheckReport,
  type CheckView,
  type ParsedTx,
} from '@/lib/check'
import { jupiterLock, streamflowLock } from '@/lib/check-locks'

const MINT = '3VNSmRLTvS54LWnynJNqEege21nzdjy1rEsPhsNxpump'
const SUPPLY = BigInt(1_000_000)
const NOW = Date.UTC(2026, 11, 31, 12)
const DAY = 86_400_000

function makeWallet() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const address = new PublicKey(Buffer.from(publicKey.export({ format: 'jwk' }).x as string, 'base64url')).toBase58()
  return { address, sign: (text: string) => sign(null, Buffer.from(text), privateKey).toString('base64') }
}
const dev = makeWallet()
const stranger = makeWallet()

function tx(tokens: number, lamports: number, more: Partial<ParsedTx> = {}): ParsedTx {
  return {
    timestamp: 1000,
    feePayer: dev.address,
    instructions: [],
    accountData: [
      { account: dev.address, nativeBalanceChange: lamports, tokenBalanceChanges: [] },
      { account: 'x', nativeBalanceChange: 0, tokenBalanceChanges: [{ userAccount: dev.address, mint: MINT, rawTokenAmount: { tokenAmount: String(tokens) } }] },
    ],
    ...more,
  }
}

test('tokens out with SOL in is a sale; a buy, a failed try and a lock are not', () => {
  const m = devMoves(
    [
      tx(-50_000, 90_000_000, { timestamp: 2000 }),
      tx(200_000, -50_000_000),
      tx(-10_000, 90_000_000, { transactionError: { x: 1 } }),
      tx(-100_000, -5_000, { instructions: [{ programId: JUPITER_LOCK }] }),
    ],
    dev.address, MINT, SUPPLY, false,
  )
  assert.deepEqual([m.sales, m.soldPct, m.sentPct, m.lastSaleAt], [1, 5, 0, 2_000_000])
})

test('a transfer is sent, not sold, even when closing the account gives the rent back', () => {
  const m = devMoves([tx(-30_000, 2_039_280)], dev.address, MINT, SUPPLY, false)
  assert.deepEqual([m.sales, m.sentPct], [0, 3])
})

test('dust sent to the wallet does not make it look active', () => {
  const dust = tx(0, 1, { feePayer: stranger.address, timestamp: 9000 })
  assert.equal(lastSignedAt([dust, tx(0, 0, { timestamp: 500 })], dev.address), 500_000)
  assert.equal(lastSignedAt([dust], dev.address), null)
})

function escrow(maker: string, over: Record<number, number> = {}): Uint8Array {
  const b = Buffer.alloc(296)
  new PublicKey(maker).toBuffer().copy(b, 72)
  const fields: Record<number, number> = { 144: NOW / 1000 + 86_400, 152: 86_400, 160: 0, 168: 113_600, 176: 1, 184: 0, 200: 0, ...over }
  for (const [at, v] of Object.entries(fields)) b.writeBigUInt64LE(BigInt(v), Number(at))
  return b
}

test('locks are read, added up by who made them, and cancelled, empty or finished ones are left out', () => {
  assert.equal(jupiterLock(escrow(dev.address, { 200: 5 })), null)
  assert.equal(jupiterLock(escrow(dev.address, { 184: 113_600 })), null)
  assert.equal(streamflowLock(new Uint8Array(40)), null)
  const mine = jupiterLock(escrow(dev.address))!
  const old = jupiterLock(escrow(dev.address, { 144: NOW / 1000 - 10 * 86_400 }))!
  const l = finishLocks([mine, old, jupiterLock(escrow(stranger.address))!], dev.address, SUPPLY, NOW)
  assert.equal(l.dev.count, 1)
  assert.equal(l.others.count, 1)
  assert.equal(l.dev.last, NOW + 2 * DAY)
  assert.equal(lockLine(l.dev), '11.3% of supply until Jan 2, 2027, Jupiter Lock')
})

test('shares are cut, never rounded up', () => {
  assert.deepEqual([11.3615, 0.119, 0.004, 0, 100].map(pctText), ['11.3%', '0.11%', 'under 0.01%', '0%', '100%'])
})

test('a note is plain words', () => {
  assert.deepEqual(cleanNote('  shipped   the crows\nand v1.2 '), { note: 'shipped the crows and v1.2' })
  for (const bad of ['go to https://x.io', 'join t.me/abc', 'claim at evil.com/now', `new CA ${MINT}`]) assert.deepEqual(cleanNote(bad), { error: 'note-link' }, bad)
  assert.deepEqual(cleanNote('a'.repeat(161)), { error: 'note-long' })
  assert.deepEqual(cleanNote('<b>hi</b> there'), { error: 'note-short' })
  assert.deepEqual(cleanNote(undefined), { error: 'note-short' })
})

const report: CheckReport = {
  mint: MINT, name: 'SolBorn', ticker: 'SBORN', dev: dev.address, shared: false,
  stats: { marketCapSol: 1, progressPct: 100, graduated: true } as CheckReport['stats'],
  heldPct: 0, locks: null, moves: null, devLastAt: NOW - 3 * 3_600_000, coinLastAt: null, market: null, page: null, readAt: NOW,
}
const view = (over: Partial<CheckView> = {}): CheckView => ({ ...report, notes: [], ...over })

test('the headline follows the last note, then the wallet', () => {
  assert.equal(devState(view({ notes: [{ note: 'hi', at: NOW - 6 * DAY }] }), NOW), 'here')
  assert.equal(devState(view({ notes: [{ note: 'hi', at: NOW - 8 * DAY }] }), NOW), 'quiet')
  assert.equal(devState(view({ devLastAt: NOW - 8 * DAY }), NOW), 'silent')
  assert.equal(devState(view({ devLastAt: null }), NOW), 'unknown')
  assert.match(stateLine(view({ dev: null, devLastAt: null }), NOW), /doesn’t name a wallet/)
  assert.match(checkPost(view(), NOW), /^is the \$SBORN dev still here\?/)
})

/* ---------- the route, with Redis in memory and the report already kept ---------- */

const kv = new Map<string, unknown>()
function redis([name, ...a]: string[]): unknown {
  const list = () => (kv.get(a[0]) as string[] | undefined) ?? []
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'mget': return a.map((k) => kv.get(k) ?? null)
    case 'set': return a.some((x) => String(x).toLowerCase() === 'nx') && kv.has(a[0]) ? null : (kv.set(a[0], a[1]), 'OK')
    case 'incr': kv.set(a[0], Number(kv.get(a[0]) ?? 0) + 1); return kv.get(a[0])
    case 'lpush': kv.set(a[0], [a[1], ...list()]); return 1
    case 'lrange': return list()
    case 'zadd': kv.set(a[0], [a[2]]); return 1
    case 'zrange': return list()
    default: return 1
  }
}
const realFetch = globalThis.fetch
const env = { url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN }
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  assert.ok(url.startsWith('https://redis.test'), `unexpected call to ${url}`)
  const body = JSON.parse(String(init?.body))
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
  kv.set(`check:report:${MINT}`, JSON.stringify(report))
})

async function send(who: typeof dev, note: string, over: Record<string, unknown> = {}, signed = note) {
  const { POST } = await import('@/app/api/check/route')
  const issuedAt = (over.issuedAt as number | undefined) ?? Date.now()
  const signature = who.sign(checkinMessage(MINT, who.address, signed, issuedAt))
  const res = await POST(new NextRequest('https://solborn.xyz/api/check', { method: 'POST', body: JSON.stringify({ mint: MINT, wallet: who.address, note, issuedAt, signature, ...over }) }))
  return { status: res.status, body: (await res.json()) as { error?: string; notes?: { note: string }[] } }
}

test('the creator wallet checks in, and the note is on the page and in the list', async () => {
  const r = await send(dev, 'added crows to the run')
  assert.equal(r.status, 200)
  assert.equal(r.body.notes?.[0].note, 'added crows to the run')
  const { GET } = await import('@/app/api/check/route')
  const page = await (await GET(new NextRequest(`https://solborn.xyz/api/check?mint=${MINT}`))).json()
  assert.equal(page.notes.length, 1)
  const list = await (await GET(new NextRequest('https://solborn.xyz/api/check'))).json()
  assert.deepEqual(list.recent.map((x: { ticker: string }) => x.ticker), ['SBORN'])
})

test('nobody else can: another wallet, a changed note, an old signature, the same one twice', async () => {
  assert.deepEqual([(await send(stranger, 'i am the dev')).body.error], ['not-creator'])
  assert.equal((await send(dev, 'we got listed', {}, 'fixed a bug')).body.error, 'auth-invalid')
  assert.equal((await send(dev, 'fixed a bug', { issuedAt: Date.now() - 6 * 60_000 })).body.error, 'auth-expired')
  assert.equal((await send(dev, 'fixed a bug', { wallet: dev.address, signature: 'x' })).body.error, 'auth-invalid')
  const issuedAt = Date.now()
  assert.equal((await send(dev, 'fixed a bug', { issuedAt })).status, 200)
  assert.equal((await send(dev, 'fixed a bug', { issuedAt })).body.error, 'note-sent')
})

test('three notes a day', async () => {
  for (const n of ['one thing', 'two things', 'three things']) assert.equal((await send(dev, n)).status, 200)
  assert.equal((await send(dev, 'four things')).body.error, 'note-limit')
})
