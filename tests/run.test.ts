import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BLOCK_W, LEAD, MAX_CANDLES, buildLevel, candlesIn, cleanCandles, practiceCandles, slots, type Block, type Candle } from '@/lib/run/level'
import { ACORNS_PER_DAY, RUN_ACORNS, freshPlayer, onDay, payRun } from '@/lib/village/requests'
import { candlesPassed, startRun, step, type Run } from '@/lib/run/physics'

const flat = (n: number, price = 1, stepS = 60): Candle[] => Array.from({ length: n }, (_, i) => [i * stepS, price, price, price, price, 1])

const TICK = 12

/**
 * Looks for any way through: every tenth of a second the button can be up,
 * pressed or kept down, and dead ends are backed out of. An empty search means
 * no player could get through.
 */
function canFinish(level: Block[], laps: number): { ok: boolean; best: number } {
  const goal = candlesIn(level) * laps
  const stack: { r: Run; held: boolean; n: number }[] = [{ r: startRun(level), held: false, n: 0 }]
  const seen = new Set<string>()
  let best = 0
  while (stack.length) {
    const { r, held, n } = stack.pop()!
    const passed = candlesPassed(level, r.x)
    best = Math.max(best, passed)
    if (passed >= goal) return { ok: true, best }
    const key = [n, Math.round(r.y / 2), Math.round(r.vy / 16), Math.round((r.x - r.cam) / 3), r.second, r.ground, held].join()
    if (seen.has(key)) continue
    seen.add(key)
    // The last one pushed is tried first: do nothing unless it fails.
    const moves = r.ground || r.second ? ['press', ...(held ? ['hold'] : []), 'up'] : [...(held ? ['hold'] : []), 'up']
    for (const m of moves) {
      const next: Run = { ...r, taken: new Set() }
      for (let k = 0; k < TICK && !next.over; k++) step(level, next, { press: m === 'press' && k === 0, held: m !== 'up' })
      if (!next.over) stack.push({ r: next, held: m !== 'up', n: n + 1 })
    }
  }
  return { ok: false, best }
}

test('broken candles are dropped and the rest sorted', () => {
  const out = cleanCandles([[2, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1], [3, 0, 1, 1, 1, 1], ['x'], null, [4, 1, 1, 1, NaN, 1]])
  assert.deepEqual(out.map((c) => c[0]), [1, 2])
  assert.deepEqual(cleanCandles('no'), [])
})

test('long charts are joined into at most MAX_CANDLES slots without losing the ends', () => {
  const c = flat(300).map((x, i): Candle => [x[0], 1 + i, 2 + i, 1 + i, 1.5 + i, 1])
  const s = slots(c, 60)
  assert.ok(s.length <= MAX_CANDLES)
  assert.equal(s[0]?.[1], 1)
  assert.equal(s[s.length - 1]?.[4], 300.5)
  assert.equal(s.reduce((n, x) => n + (x?.[5] ?? 0), 0), 300)
})

test('too few candles make no level', () => {
  assert.equal(buildLevel([], 60), null)
  assert.equal(buildLevel(flat(11), 60), null)
  assert.ok(buildLevel(flat(12), 60))
})

test('time without trades becomes a gap, never two close together', () => {
  const sparse = flat(80).filter((_, i) => i < 8 || i % 5 === 0)
  const level = buildLevel(sparse, 60)!
  const gaps = level.flatMap((b, i) => (b.gap ? [i] : []))
  assert.ok(gaps.length > 0)
  gaps.forEach((g, k) => k && assert.ok(g - gaps[k - 1] > 3))
  assert.ok(!level[level.length - 1].gap)
})

test('the start is flat and does not count', () => {
  const level = buildLevel(flat(20), 60)!
  assert.equal(level.filter((b) => b.lead).length, LEAD)
  assert.equal(candlesIn(level), 20)
  assert.equal(candlesPassed(level, 0), 0)
  assert.equal(candlesPassed(level, LEAD * BLOCK_W + 1), 1)
  assert.equal(candlesPassed(level, level.length * BLOCK_W + 1), 20)
  assert.equal(candlesPassed(level, (level.length + LEAD) * BLOCK_W + 1), 21)
})

test('a chart that fell has stairs up to the next lap, not a wall', () => {
  const falling = Array.from({ length: 40 }, (_, i): Candle => [i * 60, 100 / (i + 1), 101 / (i + 1), 90 / (i + 1), 95 / (i + 1), 1])
  const level = buildLevel(falling, 60)!
  assert.ok(level[0].h - level[level.length - 1].h <= 14)
  assert.equal(candlesIn(level), 40)
  assert.equal(candlesPassed(level, level.length * BLOCK_W - 1), 40)
  assert.equal(candlesPassed(level, level.length * BLOCK_W + 1), 40)
})

test('doing nothing loses', () => {
  const level = buildLevel(practiceCandles(5), 60)!
  const r = startRun(level)
  for (let n = 0; n < 120 * 120 && !r.over; n++) step(level, r, { press: false, held: false })
  assert.ok(r.over)
})

test('a chart pays its best run once a day, inside the daily cap', () => {
  const one = payRun(freshPlayer(1), 'frog', 3)
  assert.equal(one.earned, 3)
  assert.equal(payRun(one.player, 'frog', 2).earned, 0)
  const two = payRun(one.player, 'frog', 99)
  assert.equal(two.earned, RUN_ACORNS - 3)
  assert.equal(two.player.acorns, RUN_ACORNS)
  assert.equal(payRun({ ...freshPlayer(1), earned: ACORNS_PER_DAY - 1 }, 'cat', 5).earned, 1)
  assert.equal(payRun(freshPlayer(1), 'cat', NaN).earned, 0)
  assert.equal(onDay(two.player, 2).ran, undefined)
  assert.equal(payRun(onDay(two.player, 2), 'frog', 5).earned, 5)
})

test('every chart can be finished twice', () => {
  const stuck: string[] = []
  for (let seed = 1; seed <= 120; seed++) {
    const res = canFinish(buildLevel(practiceCandles(seed * 7919), 60)!, 2)
    if (!res.ok) stuck.push(`${seed}: stuck at ${res.best}`)
  }
  assert.deepEqual(stuck, [])
})
