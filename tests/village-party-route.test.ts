/** A visit to a graduation party through /api/village/guest, against an in-memory Redis. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

const kv = new Map<string, unknown>()
const setOf = (k: string) => (kv.get(k) ?? kv.set(k, new Set<string>()).get(k)) as Set<string>
const PET = JSON.stringify({ food: 80, joy: 80, clean: 80, at: Date.now() })

function redis([name, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'set':
      if (a.some((x) => String(x).toLowerCase() === 'nx') && kv.has(a[0])) return null
      kv.set(a[0], String(a[1]))
      return 'OK'
    case 'del': return kv.delete(a[0]) ? 1 : 0
    case 'incr': kv.set(a[0], String(Number(kv.get(a[0]) ?? 0) + 1)); return Number(kv.get(a[0]))
    case 'sadd': { const s = setOf(a[0]); const n = s.size; a.slice(1).forEach((v) => s.add(v)); return s.size - n }
    case 'sismember': return (kv.get(a[0]) as Set<string> | undefined)?.has(a[1]) ? 1 : 0
    case 'scard': return (kv.get(a[0]) as Set<string> | undefined)?.size ?? 0
    case 'hgetall': return a[0].startsWith('tama:') && petJson ? ['v', petJson, 'careDays', '1'] : []
    default: return 1
  }
}
let petJson = PET
const encoded = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(encoded) : typeof v === 'string' && v !== 'OK' ? Buffer.from(v).toString('base64') : v

const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  if (!url.startsWith('https://redis.test')) throw new Error(`unexpected ${url}`)
  const cmd = JSON.parse(String(init?.body))
  const many = url.endsWith('/pipeline') || url.endsWith('/multi-exec')
  return Response.json(many ? cmd.map((c: string[]) => ({ result: encoded(redis(c)) })) : { result: encoded(redis(cmd)) })
}) as typeof fetch
after(() => { globalThis.fetch = realFetch })
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'

const coin = (slug: string, party: boolean) => ({ slug, ticker: slug.toUpperCase(), stage: 5, stageText: '', variant: 1, beta: false, house: false, decor: {}, warm: false, party })
beforeEach(() => {
  kv.clear()
  petJson = PET
  kv.set('village:snap', JSON.stringify({ coins: [coin('host', true), coin('quiet', false)], readAt: Date.now() }))
})

async function visit(secret: string | null, ip: string, slug = 'host') {
  const { POST } = await import('@/app/api/village/guest/route')
  const headers: Record<string, string> = { 'x-forwarded-for': ip, 'cf-connecting-ip': ip, 'x-real-ip': ip }
  if (secret) headers.cookie = `sb_race=${secret}`
  const res = await POST(new NextRequest('https://solborn.xyz/api/village/guest', { method: 'POST', headers, body: JSON.stringify({ action: 'visit', slug }) }))
  return { status: res.status, body: (await res.json()) as Record<string, unknown> & { me?: { hats: string[]; hat: string; acorns: number } } }
}
const A = 'a'.repeat(32)
const B = 'b'.repeat(32)

test('a guest with a pet gets the cap once, even when it already came by today', async () => {
  kv.set('village:snap', String(kv.get('village:snap')).replace('"party":true', '"party":false'))
  assert.equal((await visit(A, '1.1.1.1')).body.party, undefined)
  kv.set('village:snap', String(kv.get('village:snap')).replace('"party":false', '"party":true'))
  const first = await visit(A, '1.1.1.1')
  assert.equal(first.status, 200)
  assert.equal(first.body.party, 3)
  assert.deepEqual([first.body.me?.hats, first.body.me?.hat, first.body.me?.acorns], [['grad'], 'grad', 3])
  assert.equal((await visit(A, '2.2.2.2')).body.party, undefined, 'same pet, new network')
  assert.equal((await visit(B, '1.1.1.1')).body.party, undefined, 'new cookie, same network')
  assert.equal((await visit(B, '3.3.3.3')).body.party, 3)
})

test('no pet or no party, no cap', async () => {
  assert.equal((await visit(null, '1.1.1.1')).body.party, undefined)
  assert.equal((await visit(A, '1.1.1.1', 'quiet')).body.party, undefined)
  petJson = ''
  assert.equal((await visit(A, '4.4.4.4')).body.party, undefined)
})
