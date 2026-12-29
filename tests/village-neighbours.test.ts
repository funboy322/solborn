/** Neighbours: who shows in the village and waving, through the real routes with a fake Redis. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { publicIdOf } from '../src/lib/race-store'
import { playerName } from '../src/lib/race'
import { dayOf } from '../src/lib/pet/state'
import { DRAWN_PER_HOUSE, neighbourSpots, wavesLine, type Neighbour } from '../src/lib/village/neighbours'
import { markHere, neighboursNow, waveAt, wavesFor } from '../src/lib/village/neighbours-store'

const kv = new Map<string, string>()
const hashes = new Map<string, Map<string, string>>()
let hatched = true
const h = (k: string) => hashes.get(k) ?? hashes.set(k, new Map()).get(k)!
function redis([name, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'set': kv.set(a[0], String(a[1])); return 'OK'
    case 'incr': kv.set(a[0], String(Number(kv.get(a[0]) ?? 0) + 1)); return Number(kv.get(a[0]))
    case 'hset': h(a[0]).set(a[1], a[2]); return 1
    case 'hsetnx': if (h(a[0]).has(a[1])) return 0; h(a[0]).set(a[1], a[2]); return 1
    case 'hgetall':
      if (a[0].startsWith('tama:')) return hatched ? ['v', JSON.stringify({ food: 80, joy: 80, energy: 80, at: Date.now() })] : []
      return [...h(a[0])].flat()
    default: return 1
  }
}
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
beforeEach(() => { kv.clear(); hashes.clear(); hatched = true })

const A = 'a'.repeat(16), B = 'b'.repeat(16), C = 'c'.repeat(16)
const NOON = 20815 * 86_400_000 + 12 * 3_600_000

test('a hatched pet shows at the last house it visited, and never to itself', async () => {
  await markHere(A, '1.1.1.1', 'dad', NOON)
  await markHere(A, '1.1.1.1', 'sborn', NOON + 1000)
  const seen = await neighboursNow(B, NOON + 2000)
  assert.deepEqual(seen.map((n) => [n.id, n.slug, n.name]), [[A, 'sborn', playerName(A)]])
  assert.deepEqual(await neighboursNow(A, NOON + 2000), [])
  assert.ok(![...hashes].some(([k, v]) => (k + [...v].join()).includes('1.1.1.1')), 'no raw address')
})

test('no pet, no neighbour', async () => {
  hatched = false
  await markHere(A, '1.1.1.1', 'dad', NOON)
  assert.deepEqual(await neighboursNow(null, NOON), [])
})

test('one connection shows one pet, one pet on two connections shows once', async () => {
  await markHere(A, '1.1.1.1', 'dad', NOON)
  await markHere(B, '1.1.1.1', 'dad', NOON + 1)
  await markHere(B, '2.2.2.2', 'dad', NOON + 2)
  assert.deepEqual((await neighboursNow(null, NOON + 3)).map((n) => n.id), [B])
})

test('a pet stays for 24 hours across midnight, then goes', async () => {
  await markHere(A, '1.1.1.1', 'dad', NOON)
  assert.equal((await neighboursNow(null, NOON + 23 * 3_600_000)).length, 1)
  assert.equal((await neighboursNow(null, NOON + 25 * 3_600_000)).length, 0)
})

test('the OG number and hat show', async () => {
  kv.set(`village:p:${A}`, JSON.stringify({ acorns: 0, earned: 0, done: [], carry: null, day: dayOf(NOON), hats: ['og'], hat: 'og', og: 4 }))
  await markHere(A, '1.1.1.1', 'dad', NOON)
  const [n] = await neighboursNow(null, NOON)
  assert.deepEqual([n.hat, n.og], ['og', 4])
})

test('junk in Redis is skipped', async () => {
  h(`vhere:${dayOf(NOON)}`).set('x', '"junk"').set('y', JSON.stringify({ id: A, slug: 'dad', at: NOON, stage: 9, variant: 1 }))
  assert.deepEqual(await neighboursNow(null, NOON), [])
})

test('waves count pets, once a day per connection', async () => {
  assert.equal(await waveAt(B, A, '2.2.2.2', NOON), true)
  assert.equal(await waveAt(B, A, '2.2.2.2', NOON), false)
  assert.equal(await waveAt(C, A, '3.3.3.3', NOON), true)
  assert.deepEqual(await wavesFor(A, NOON), { count: 2, names: [playerName(B), playerName(C)] })
  assert.equal((await wavesFor(B, NOON)).count, 0)
})

test('the wave route wants a pet, a real neighbour and not yourself', async () => {
  const { POST } = await import('../src/app/api/village/wave/route')
  const secret = 'd'.repeat(32)
  const me = await publicIdOf(secret)
  const post = async (to: unknown, cookie = `sb_race=${secret}`) => {
    const res = await POST(new NextRequest('https://solborn.xyz/api/village/wave', { method: 'POST', body: JSON.stringify({ to }), headers: { cookie, 'cf-connecting-ip': '9.9.9.9' } }))
    return [res.status, await res.json()]
  }
  assert.deepEqual(await post(A), [404, { error: 'not-here' }])
  await markHere(A, '1.1.1.1', 'dad')
  assert.deepEqual(await post('x'), [400, { error: 'bad-request' }])
  assert.deepEqual(await post(me), [400, { error: 'bad-request' }])
  assert.deepEqual(await post(A, ''), [401, { error: 'no-pet' }])
  assert.deepEqual(await post(A), [200, { added: true }])
  assert.deepEqual(await post(A), [200, { added: false }])
  hatched = false
  assert.deepEqual(await post(A), [401, { error: 'no-pet' }])
})

test('spots stay by their house and do not overlap; the line reads well', () => {
  const n = (id: string, slug: string): Neighbour => ({ id, name: id, slug, stage: 1, variant: 0, hat: null })
  const many = Array.from({ length: 9 }, (_, i) => n(`p${i}`, 'b'))
  const s = neighbourSpots([...many, n('q', 'elsewhere')], ['a', 'b'])
  assert.equal(s.length, DRAWN_PER_HOUSE)
  assert.equal(new Set(s.map((x) => `${x.x},${x.y}`)).size, DRAWN_PER_HOUSE)
  assert.equal(wavesLine({ count: 0, names: [] }), null)
  assert.equal(wavesLine({ count: 1, names: ['Ann'] }), 'Ann waved at you.')
  assert.equal(wavesLine({ count: 2, names: ['Ann', 'Bo'] }), 'Ann and 1 other waved at you.')
})
