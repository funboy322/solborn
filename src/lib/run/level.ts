/**
 * Chart run: a coin's price chart as a level. Pure, so the server builds it
 * and the tests can run a bot through it.
 *
 * Every candle becomes a block as tall as its closing price. A stretch with
 * no trades becomes a gap, a long upper wick becomes a pole to jump over, and
 * the candles with the most volume carry an acorn. Steps between blocks are
 * kept inside what a pet can jump, so every chart can be finished.
 *
 * The chart repeats in laps, and each lap is harder: see lapOf.
 */

/** Time (s), open, high, low, close, volume. */
export type Candle = readonly [number, number, number, number, number, number]

export interface Block {
  /** Top of the block above the bottom of the scene, in scene pixels. 0 for a gap. */
  h: number
  /** Closed at or above its open. */
  up: boolean
  gap?: true
  wick?: true
  acorn?: true
  /** A crow flies in over this block: jump over a low one, stay down under a high one. */
  crow?: 'low' | 'high'
  /** Wooden: the flat start, or the stairs back up to it. Doesn't count as a candle. */
  lead?: true
}

/** Block width in scene pixels. */
export const BLOCK_W = 30
export const LEAD = 6
export const MAX_CANDLES = 90
export const MIN_CANDLES = 12
export const WICK_H = 11
const H_MIN = 26
const H_MAX = 104
const STEP_UP = 24
const STEP_DOWN = 44
const STAIR = 14
/** Solid blocks kept between two gaps, and between a pole and anything else to jump. */
const GAP_ROOM = 4
const WICK_ROOM = 4
const WICK_MIN = 0.02

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))]

/** Candles from the wire, oldest first, with anything broken left out. */
export function cleanCandles(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<number>()
  return raw
    .filter((c): c is Candle => Array.isArray(c) && c.length >= 6 && c.every((v) => typeof v === 'number' && Number.isFinite(v)))
    .filter((c) => c[1] > 0 && c[2] > 0 && c[3] > 0 && c[4] > 0 && c[5] >= 0)
    .sort((a, b) => a[0] - b[0])
    .filter((c) => !seen.has(c[0]) && Boolean(seen.add(c[0])))
}

/** Joins candles of `step` seconds into at most MAX_CANDLES slots; a slot without trades is null. */
export function slots(candles: readonly Candle[], step: number): (Candle | null)[] {
  if (candles.length === 0) return []
  const first = candles[0][0]
  const count = Math.floor((candles[candles.length - 1][0] - first) / step) + 1
  const size = step * Math.max(1, Math.ceil(count / MAX_CANDLES))
  const out: (Candle | null)[] = []
  for (const c of candles) {
    const i = Math.floor((c[0] - first) / size)
    while (out.length <= i) out.push(null)
    const p = out[i]
    out[i] = p ? [p[0], p[1], Math.max(p[2], c[2]), Math.min(p[3], c[3]), c[4], p[5] + c[5]] : c
  }
  return out
}

/** The level, or null when there are too few candles to run on. */
export function buildLevel(candles: readonly Candle[], step: number): Block[] | null {
  const row = slots(candles, step)
  const traded = row.filter((c): c is Candle => c !== null)
  if (traded.length < MIN_CANDLES) return null

  // Log price, cut at the 5th and 95th percentile so one spike doesn't flatten the rest.
  const logs = traded.map((c) => Math.log(c[4])).sort((a, b) => a - b)
  const lo = quantile(logs, 0.05)
  const hi = quantile(logs, 0.95)
  const range = Math.max(hi - lo, 0.08)
  const height = (c: Candle) => H_MIN + (H_MAX - H_MIN) * Math.min(1, Math.max(0, (Math.log(c[4]) - lo) / range))

  const blocks: Block[] = []
  let h = Math.round(height(traded[0]))
  for (let i = 0; i < LEAD; i++) blocks.push({ h, up: true, lead: true })

  let sinceGap = 0
  row.forEach((c, i) => {
    if (!c) {
      // Long quiet stretches would be all holes: one gap, then flat ground at the last price.
      // Never right behind a step up: whoever jumps the step would land in the hole.
      const [b2, b1] = blocks.slice(-2)
      const gap = sinceGap >= GAP_ROOM && i < row.length - 1 && b1.h - b2.h <= 8
      sinceGap = gap ? 0 : sinceGap + 1
      blocks.push(gap ? { h: 0, up: false, gap: true } : { h, up: false })
      return
    }
    const afterGap = blocks[blocks.length - 1].gap
    h = Math.round(Math.min(h + (afterGap ? 10 : STEP_UP), Math.max(h - STEP_DOWN, height(c))))
    sinceGap++
    blocks.push({ h, up: c[4] >= c[1] })
  })

  const at = (i: number) => blocks[LEAD + i]
  // Poles where the price shot up and came back, away from gaps and steps.
  const wickOf = (c: Candle) => (c[2] - Math.max(c[1], c[4])) / Math.max(c[1], c[4])
  const wicks = traded.map(wickOf).sort((a, b) => a - b)
  const tall = Math.max(WICK_MIN, quantile(wicks, 0.6))
  let lastWick = -WICK_ROOM
  row.forEach((c, i) => {
    if (!c || i < 3 || i - lastWick < WICK_ROOM || wickOf(c) < tall) return
    const [before, after, later] = [at(i - 1), at(i + 1), at(i + 2)]
    if (!after || !later || before.gap || after.gap || later.gap) return
    // Low enough to clear from the block before, with room to land behind it.
    if (at(i).h - before.h > 14 || after.h - at(i).h > 12 || later.h - at(i).h > 24) return
    at(i).wick = true
    lastWick = i
  })

  // Acorns on the busiest candles, about one in six.
  const busy = row
    .map((c, i) => ({ i, v: c ? c[5] : -1 }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, Math.max(3, Math.round(traded.length / 6)))
  for (const { i } of busy) if (i > 1) at(i).acorn = true

  // A chart that ends far below its start would meet the next lap as a wall: stairs lead up to it.
  for (let s = blocks[blocks.length - 1].h + STAIR; s < blocks[0].h; s += STAIR) blocks.push({ h: s, up: true, lead: true })

  return blocks
}

/** The first crow comes after this many blocks. */
const FIRST_CROW = LEAD + 12
/** Laps, counted from 0, from which a low crow can come right behind a hole and right before one. */
const HOLE_BEFORE = 3
const HOLE_BEHIND = 1
/** Per lap, the last one for every lap after it: how often a hole is wider, and a crow comes where one fits. */
const LAPS = [
  { wide: 0.25, wider: 0, crows: 0.6, apart: 5 },
  { wide: 0.5, wider: 0, crows: 0.75, apart: 4 },
  { wide: 0.75, wider: 0.25, crows: 0.85, apart: 4 },
  { wide: 0.95, wider: 0.5, crows: 0.95, apart: 3 },
] as const

/** 0 to 1, always the same for the same three numbers. */
function chance(a: number, b: number, c: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b) ^ Math.imul(c + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

function makeLap(level: readonly Block[], lap: number): readonly Block[] {
  const { wide, wider, crows, apart } = LAPS[Math.min(lap, LAPS.length - 1)]
  const out: Block[] = [...level]
  const solid = (i: number) => i >= 0 && i < out.length && !out[i].gap
  const clear = (i: number) => solid(i) && !out[i].wick
  level.forEach((b, j) => {
    if (!b.gap) return
    const roll = chance(j, lap, level.length)
    for (let w = 1; w <= 2 && roll < (w === 1 ? wide : wider); w++) {
      // What's left behind the hole has to be room enough to land and jump again.
      const lands = [1, 2, 3].every((k) => clear(j + w + k))
      if (!lands || out[j + w].acorn || out[j + w].lead || out[j + w + 1].h - out[j - 1].h > 8) break
      out[j + w] = { h: 0, up: false, gap: true }
    }
  })
  let last = -Infinity
  out.forEach((b, i) => {
    if (i < FIRST_CROW || i - last < apart || b.lead || b.acorn) return
    if (![-1, 0, 1].every((k) => clear(i + k)) || Math.abs(b.h - out[i - 1].h) > 8 || Math.abs(out[i + 1].h - b.h) > 8) return
    if (chance(i, lap + 100, level.length) >= crows) return
    // Room to land before a crow and behind it; later a hole can be right there, and one long jump goes over both.
    const before = solid(i - 2)
    const low = (before || lap >= HOLE_BEFORE) && (solid(i + 2) || lap >= HOLE_BEHIND)
    if (!low && !before) return
    const high = !low || (before && chance(i, lap + 200, level.length) < 0.5)
    out[i] = { ...b, crow: high ? 'high' : 'low' }
    last = i
  })
  return out
}

const made = new WeakMap<readonly Block[], (readonly Block[])[]>()

/** The chart as it is on one lap, counted from 0: wider holes and more crows each time round. */
export function lapOf(level: readonly Block[], lap: number): readonly Block[] {
  let laps = made.get(level)
  if (!laps) made.set(level, (laps = []))
  return (laps[lap] ??= makeLap(level, lap))
}

/** Hills for a coin without enough trades: same rules, made-up prices, and the page says so. */
export function practiceCandles(seed: number, count = 70): Candle[] {
  let s = seed % 2147483647 || 1
  const r = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  const out: Candle[] = []
  let p = 100
  for (let i = 0; i < count; i++) {
    const open = p
    p = Math.max(20, p * (1 + (r() - 0.46) * 0.24))
    const high = Math.max(open, p) * (1 + (r() < 0.3 ? r() * 0.12 : 0.004))
    if (i > 5 && r() < 0.07) continue
    out.push([i * 60, open, high, Math.min(open, p) * 0.99, p, 1 + r() * 100])
  }
  return out
}

/** Candles in one lap: everything but the start. */
export const candlesIn = (level: readonly Block[]) => level.length - level.filter((b) => b.lead).length
