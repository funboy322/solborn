/** The weekly bear: its rules, then its store and the ears against an in-memory Redis. */
import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { BEAR_ACORNS, BEAR_HAT, FIRST_HP, HIT_CAP, MIN_HP, bearGift, bearPost, hitOf, leavesIn, nextHp, weekEnds, weekOf, type BearFacts } from '@/lib/village/bear'
import { bearDots } from '@/lib/village/bear-art'
import { bearNews, bearView, claimBear, ensureBear, hitBear } from '@/lib/village/bear-store'
import { bearStory, buildEdition } from '@/lib/village/news'
import { buyHat } from '@/lib/village/requests'
import { publicIdOf } from '@/lib/race-store'

const DAY = 86_400_000
const dayAt = (iso: string) => Date.parse(iso) / DAY

test('the week runs from Monday to Sunday, UTC', () => {
  const monday = dayAt('2026-12-28T00:00:00Z')
  const week = weekOf(monday)
  assert.equal(weekOf(monday - 1), week - 1)
  assert.equal(weekOf(monday + 6), week)
  assert.equal(weekOf(monday + 7), week + 1)
  assert.equal(new Date(weekEnds(week)).toISOString(), '2027-01-04T00:00:00.000Z')
})

test('only the candles a best run grew by hit the bear, up to the cap', () => {
  assert.equal(hitOf(0, 20), 20)
  assert.equal(hitOf(20, 35), 15)
  assert.equal(hitOf(35, 20), 0)
  assert.equal(hitOf(0, 5000), HIT_CAP)
  assert.equal(hitOf(80, 5000), HIT_CAP - 80)
  assert.equal(hitOf(HIT_CAP + 1, 5000), 0)
})

test('a beaten bear comes back stronger, one that got away weaker', () => {
  const bear = (hp: number, total: number, down: boolean): BearFacts => ({ n: 1, hp, total, downAt: down ? 1 : null, downBy: null })
  assert.equal(nextHp(null), FIRST_HP)
  assert.equal(nextHp(bear(300, 310, true)), 450)
  assert.equal(nextHp(bear(300, 1234, true)), 1230)
  assert.equal(nextHp(bear(300, 40, false)), 200)
  assert.equal(nextHp(bear(200, 0, false)), MIN_HP)
})

test('time left and the post read well', () => {
  assert.equal(leavesIn(5 * DAY + 1), '5 days')
  assert.equal(leavesIn(30 * 3_600_000), '30 h')
  assert.equal(leavesIn(90_000), '2 min')
  assert.match(bearPost({ n: 1, hp: 300, left: 214, down: false }), /214 of 300/)
  assert.doesNotMatch(bearPost({ n: 1, hp: 300, left: 0, down: true }), /left/)
})

test('the ears are a gift: worn at once, never sold, given once', () => {
  const p = { acorns: 200, earned: 0, done: [], carry: null, day: 0, hats: [], hat: null } as unknown as Parameters<typeof bearGift>[0]
  assert.deepEqual(buyHat(p, BEAR_HAT), { error: 'no-hat' })
  const q = bearGift(bearGift(p))
  assert.deepEqual([q.hats, q.hat, q.acorns], [[BEAR_HAT], BEAR_HAT, 200 + 2 * BEAR_ACORNS])
})

test('every pose stands on the ground and fits its picture', () => {
  for (const pose of ['stand', 'roar', 'hurt', 'asleep'] as const)
    for (const frame of [0, 1] as const) {
      const dots = bearDots(pose, frame)
      assert.ok(Math.min(...dots.map((d) => d.y)) >= -1 && Math.max(...dots.map((d) => d.y)) < 69, pose)
      assert.ok(Math.max(...dots.map((d) => Math.abs(d.x))) < 46, pose)
    }
})

test('the Village Post tells of a beaten bear', () => {
  const bear = { n: 2, hp: 450, pets: 1, by: 'Moss' }
  const e = buildEdition(5, [], [], [], bear)
  assert.equal(e.headline, 'The village beat the bear')
  assert.deepEqual(e.bear, bear)
  assert.match(bearStory(bear), /^Bear 2 gave up\. One pet took 450 /)
  assert.equal('bear' in buildEdition(5, [], [], []), false)
})

// ---- against an in-memory Redis ----

const kv = new Map<string, unknown>()
const make = <T>(k: string, f: () => T): T => (kv.get(k) ?? kv.set(k, f()).get(k)) as T
const hash = (k: string) => make(k, () => new Map<string, string>())
const zset = (k: string) => make(k, () => new Map<string, number>())
const set = (k: string) => make(k, () => new Set<string>())

function redis([name, k, ...a]: string[]): unknown {
  switch (name.toLowerCase()) {
    case 'get': return kv.get(k) ?? null
    case 'set':
      if (a.some((x) => String(x).toLowerCase() === 'nx') && kv.has(k)) return null
      kv.set(k, String(a[0]))
      return 'OK'
    case 'del': return kv.delete(k) ? 1 : 0
    case 'incr': kv.set(k, String(Number(kv.get(k) ?? 0) + 1)); return Number(kv.get(k))
    case 'hset': for (let i = 0; i < a.length; i += 2) hash(k).set(a[i], String(a[i + 1])); return 1
    case 'hsetnx': if (hash(k).has(a[0])) return 0; hash(k).set(a[0], String(a[1])); return 1
    case 'hincrby': hash(k).set(a[0], String(Number(hash(k).get(a[0]) ?? 0) + Number(a[1]))); return Number(hash(k).get(a[0]))
    case 'hgetall': return kv.has(k) ? [...hash(k)].flat() : []
    case 'hmget': return a.map((f) => (kv.has(k) ? (hash(k).get(f) ?? null) : null))
    case 'zincrby': zset(k).set(a[1], (zset(k).get(a[1]) ?? 0) + Number(a[0])); return String(zset(k).get(a[1]))
    case 'zscore': return kv.has(k) && zset(k).has(a[0]) ? String(zset(k).get(a[0])) : null
    case 'zcard': return kv.has(k) ? zset(k).size : 0
    case 'zrange': return kv.has(k) ? [...zset(k)].sort((x, y) => y[1] - x[1]).slice(Number(a[0]), Number(a[1]) + 1).flatMap(([m, s]) => [m, String(s)]) : []
    case 'sadd': { const n = set(k).size; a.forEach((v) => set(k).add(v)); return set(k).size - n }
    case 'srem': return a.filter((v) => set(k).delete(v)).length
    case 'sismember': return kv.has(k) && set(k).has(a[0]) ? 1 : 0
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
beforeEach(() => kv.clear())

const NOW = Date.now()
const WEEK = weekOf(Math.floor(NOW / DAY))
const LOOK = { stage: 2 as const, variant: 3, hat: null }
const A = 'a1'.repeat(8)
const B = 'b2'.repeat(8)

test('hits add up, the last one fells it, and later runs only count for the next bear', async () => {
  assert.deepEqual(await hitBear(WEEK, A, 90, LOOK, NOW), { n: 1, hp: 300, left: 210, down: false, hit: 90, felled: false })
  assert.equal((await hitBear(WEEK, A, 0, LOOK, NOW)).left, 210)
  await hitBear(WEEK, B, 100, LOOK, NOW)
  await hitBear(WEEK, B, 90, LOOK, NOW)
  const last = await hitBear(WEEK, A, 40, LOOK, NOW)
  assert.deepEqual([last.left, last.down, last.felled, last.hit], [0, true, true, 40])
  const late = await hitBear(WEEK, 'c3'.repeat(8), 100, LOOK, NOW)
  assert.deepEqual([late.hit, late.felled, late.down], [0, false, true])

  const v = await bearView(A, NOW)
  assert.deepEqual([v.n, v.left, v.down, v.hitters, v.reward, v.taken], [1, 0, true, 2, WEEK, false])
  assert.deepEqual(v.top.map((h) => [h.hit, h.you ?? false]), [[190, false], [130, true]])
  assert.equal(v.downBy, v.me?.name)

  // 420 candles were run that week, but half as strong again is more.
  const next = await ensureBear(WEEK + 1)
  assert.deepEqual([next.n, next.hp, next.total], [2, 450, 0])
  const news = await bearNews(Math.floor(NOW / DAY))
  assert.deepEqual([news?.n, news?.hp, news?.pets], [1, 300, 2])
  assert.equal(await bearNews(Math.floor(NOW / DAY) - 7), null)
})

test('two runs at once can’t both finish it', async () => {
  await hitBear(WEEK, A, 100, LOOK, NOW)
  await hitBear(WEEK, A, 100, LOOK, NOW)
  await hitBear(WEEK, A, 90, LOOK, NOW)
  const both = await Promise.all([hitBear(WEEK, A, 50, LOOK, NOW), hitBear(WEEK, B, 50, LOOK, NOW)])
  assert.equal(both.filter((r) => r.felled).length, 1)
})

test('a bear nobody beat leaves no reward', async () => {
  await hitBear(WEEK - 1, A, 60, LOOK, NOW)
  const v = await bearView(A, NOW)
  assert.deepEqual([v.reward, v.n, v.hp, v.top.length], [null, 2, 200, 0])
  assert.deepEqual(v.last, { n: 1, hp: 300, left: 240, down: false })
  assert.equal(await claimBear(WEEK - 1, A), false)
})

test('last week’s ears wait, and are handed over once, only to those who hit it', async () => {
  const { POST } = await import('@/app/api/village/me/route')
  const secret = 'a'.repeat(32)
  const id = await publicIdOf(secret)
  for (const hit of [100, 100, 100]) await hitBear(WEEK - 1, id, hit, LOOK, NOW)
  assert.equal((await bearView(id, NOW)).reward, WEEK - 1)
  const take = async (who: string, week: unknown) => {
    const res = await POST(
      new NextRequest('https://solborn.xyz/api/village/me', {
        method: 'POST',
        headers: { cookie: `sb_race=${who}`, 'x-forwarded-for': '1.1.1.1' },
        body: JSON.stringify({ action: 'bear', week }),
      }),
    )
    return { status: res.status, body: (await res.json()) as { error?: string; me?: { hats: string[]; hat: string; acorns: number } } }
  }
  assert.equal((await take('b'.repeat(32), WEEK - 1)).body.error, 'no-reward')
  assert.equal((await take(secret, WEEK)).body.error, 'no-reward')
  assert.equal((await take(secret, 'x')).body.error, 'no-reward')
  const first = await take(secret, WEEK - 1)
  assert.deepEqual([first.status, first.body.me?.hats, first.body.me?.hat, first.body.me?.acorns], [200, [BEAR_HAT], BEAR_HAT, BEAR_ACORNS])
  assert.equal((await take(secret, WEEK - 1)).body.error, 'no-reward')
  assert.equal((await bearView(id, NOW)).reward, null)
})
