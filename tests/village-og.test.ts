/** The OG hat: its rules, and a claim through /api/village/og with the claim script scripted. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { dropOgHat, giveOgHat, hasHelped } from '../src/lib/village/og-hat'
import { publicIdOf } from '../src/lib/race-store'
import { buyHat, freshPlayer, partyGift } from '../src/lib/village/requests'

const kv = new Map<string, unknown>()
let hatched = true
let script: unknown[] = ['ok', 3, '']
let claims: string[][] = []
function redis([name, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'set':
      if (a.some((x) => String(x).toLowerCase() === 'nx') && kv.has(a[0])) return null
      kv.set(a[0], String(a[1]))
      return 'OK'
    case 'del': return kv.delete(a[0]) ? 1 : 0
    case 'incr': kv.set(a[0], String(Number(kv.get(a[0]) ?? 0) + 1)); return Number(kv.get(a[0]))
    case 'hlen': return 3
    case 'hgetall': return a[0].startsWith('tama:') && hatched ? ['v', JSON.stringify({ food: 80, joy: 80, energy: 80, at: Date.now() })] : []
    case 'eval': claims.push(a); return script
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

const SECRET = 'a'.repeat(32)
const TOKEN = 'b'.repeat(64)
beforeEach(() => {
  kv.clear()
  kv.set(`petwallet:${TOKEN}`, 'Wallet1')
  hatched = true
  script = ['ok', 3, '']
  claims = []
})
async function claim(cookie = `sb_race=${SECRET}; sb_pet_wallet=${TOKEN}`) {
  const { POST } = await import('../src/app/api/village/og/route')
  const res = await POST(new NextRequest('https://solborn.xyz/api/village/og', { method: 'POST', headers: { cookie, 'cf-connecting-ip': '1.1.1.1' } }))
  return { status: res.status, body: (await res.json()) as { error?: string; status?: { mine: number | null; hat: string | null } } }
}
const stored = (id: string) => JSON.parse(String(kv.get(`village:p:${id}`)))

test('helping counts, gifts do not', () => {
  const p = freshPlayer(1)
  assert.equal(hasHelped(p), false)
  assert.equal(hasHelped(partyGift(p)), false, 'a party cap alone is not help')
  assert.equal(hasHelped({ ...p, done: ['dad'] }), true)
  assert.equal(hasHelped({ ...p, acorns: 5 }), true)
  assert.equal(hasHelped({ ...p, hats: ['cap'] }), true, 'a bought hat was paid with earned acorns')
})

test('the hat is given once, not sold, and can move', () => {
  const p = giveOgHat({ ...freshPlayer(1), acorns: 99 }, 7)
  assert.deepEqual([p.og, p.hats, p.hat], [7, ['og'], 'og'])
  assert.deepEqual(giveOgHat(p, 7).hats, ['og'])
  assert.deepEqual([dropOgHat(p).og, dropOgHat(p).hats, dropOgHat(p).hat], [undefined, [], null])
  assert.deepEqual(buyHat({ ...freshPlayer(1), acorns: 99 }, 'og'), { error: 'no-hat' })
})

test('a claim needs a signed-in wallet and a hatched pet', async () => {
  assert.equal((await claim(`sb_race=${SECRET}`)).body.error, 'signed-out')
  assert.equal((await claim(`sb_pet_wallet=${TOKEN}`)).body.error, 'no-pet')
  hatched = false
  assert.equal((await claim()).body.error, 'no-pet')
  assert.equal(claims.length, 0)
})

test('a claim saves the number, and no raw address is stored', async () => {
  const id = await publicIdOf(SECRET)
  const r = await claim()
  assert.equal(r.status, 200)
  assert.deepEqual([r.body.status?.mine, r.body.status?.hat], [3, 'og'])
  assert.equal(stored(id).og, 3)
  assert.equal(claims[0].at(-1), '0', 'the script is told this player has not helped')
  assert.ok(!claims[0].includes('1.1.1.1'))
  assert.equal(kv.has(`village:lock:${id}`), false)
})

test('claiming from another browser takes the hat off the old pet', async () => {
  kv.set('village:p:old', JSON.stringify(giveOgHat(freshPlayer(1), 3)))
  script = ['ok', '3', 'p:old']
  assert.equal((await claim()).body.status?.mine, 3)
  assert.deepEqual([stored('old').hats, stored('old').og], [[], undefined])
})

test('a refusal changes nothing', async () => {
  script = ['all-gone']
  assert.deepEqual(await claim(), { status: 409, body: { error: 'all-gone' } })
  assert.equal([...kv.keys()].some((k) => k.startsWith('village:p:')), false)
})
