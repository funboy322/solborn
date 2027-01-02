/**
 * The wallet map on /check/<coin>: who holds the coin, which of those wallets
 * are tied to the dev or to each other, and where each one is drawn. Pure and
 * client-safe; the reads are in check-map-server.ts.
 *
 * A tie is one of two facts: coins came from the dev, or a wallet's first SOL
 * came from the dev, from another big holder, or from a wallet that also
 * started another one here. Exchanges and bots start thousands of wallets, so
 * they never count as a tie.
 */

import { pctText } from '@/lib/check'

export interface MapWallet {
  wallet: string
  pct: number
  /** Share of supply the dev sent it, in the moves that were read. */
  gotPct: number
  /** Who sent its first SOL, when that is a tie. */
  source: string | null
}

/** Wallets started by the same one. `source` may be the dev, a holder, or a wallet outside the list. */
export interface MapGroup {
  source: string
  from: 'dev' | 'holder' | 'outside'
  /** May hold the dev's own address. */
  members: string[]
}

export interface CoinMap {
  wallets: MapWallet[]
  groups: MapGroup[]
  dev: string | null
  /** Who holds the supply, in percent. */
  supply: { pool: number; locked: number; dev: number; programs: number }
  /** The curve or the PumpSwap pool. */
  poolName: string
  /** Wallets whose first SOL couldn't be traced. */
  untraced: number
  readAt: number
}

export const TOP = 10

/** Who counts as tied. `steady` are wallets that send SOL to everyone: exchanges, bridges, bots. */
export function findGroups(wallets: string[], dev: string | null, sources: Map<string, string | null>, steady: (source: string) => boolean): MapGroup[] {
  const all = dev ? [dev, ...wallets] : wallets
  const by = new Map<string, string[]>()
  for (const w of all) {
    const from = sources.get(w)
    if (from && from !== w) by.set(from, [...(by.get(from) ?? []), w])
  }
  const held = new Set(wallets)
  const out: MapGroup[] = []
  for (const [source, members] of by) {
    const from = source === dev ? 'dev' : held.has(source) ? 'holder' : 'outside'
    if (from === 'outside' && members.length < 2) continue
    if (from !== 'dev' && steady(source)) continue
    out.push({ source, from, members })
  }
  return out
}

/** Wallets tied to the dev: started by it, sent coins by it, or started by the same wallet as the dev. */
export function devTies(map: CoinMap): Set<string> {
  const ties = new Set(map.wallets.filter((w) => w.gotPct > 0).map((w) => w.wallet))
  if (!map.dev) return ties
  for (const g of map.groups) {
    if (g.from !== 'dev' && !g.members.includes(map.dev)) continue
    for (const m of g.members) ties.add(m)
    if (g.from === 'holder') ties.add(g.source)
  }
  ties.delete(map.dev)
  return ties
}

/** Tied to anyone at all. */
export const inGroup = (map: CoinMap, wallet: string): boolean => map.groups.some((g) => g.source === wallet || g.members.includes(wallet))

const sumOf = (map: CoinMap, ids: Iterable<string>) => {
  const set = new Set(ids)
  return map.wallets.filter((w) => set.has(w.wallet)).reduce((n, w) => n + w.pct, 0)
}

export const topPct = (map: CoinMap): number => map.wallets.slice(0, TOP).reduce((n, w) => n + w.pct, 0)

const wallets = (n: number) => `${n} ${n === 1 ? 'wallet' : 'wallets'}`

/** What the map shows, in plain sentences. Facts only: a tie is not called one person. */
export function mapLines(map: CoinMap): string[] {
  const lines: string[] = []
  const n = map.wallets.length
  if (n === 0) return ['We found no wallets holding this coin outside the pool and locks.']
  const given = map.wallets.filter((w) => w.gotPct > 0)
  if (given.length) lines.push(`The dev sent coins to ${wallets(given.length)} here. They hold ${pctText(sumOf(map, given.map((w) => w.wallet)))} now.`)
  for (const g of map.groups) {
    const others = g.members.filter((m) => m !== map.dev)
    const withDev = map.dev !== null && g.members.includes(map.dev)
    if (g.from === 'dev') lines.push(`The dev sent the first SOL to ${wallets(others.length)} here. ${others.length === 1 ? 'It holds' : 'They hold'} ${pctText(sumOf(map, others))}.`)
    else if (g.from === 'holder') {
      const held = pctText(sumOf(map, [g.source, ...others]))
      lines.push(withDev ? `One of the holders sent the dev’s wallet its first SOL. ${others.length ? 'Together with others it started, it holds' : 'It holds'} ${held}.` : `One holder sent the first SOL to ${others.length === 1 ? 'another' : `${others.length} others`}. Together they hold ${held}.`)
    } else if (withDev) lines.push(`The same wallet sent the first SOL to the dev and to ${wallets(others.length)} here. ${others.length === 1 ? 'It holds' : 'They hold'} ${pctText(sumOf(map, others))}.`)
    else lines.push(`The same wallet sent the first SOL to ${wallets(others.length)} here. Together they hold ${pctText(sumOf(map, others))}.`)
  }
  const traced = n - map.untraced
  // Wallets nobody could trace say nothing about ties, so they never count as clean.
  if (lines.length === 0 && traced > 0) lines.push(`No ties found between ${traced === n ? `the ${n} biggest wallets` : `${traced} of the ${n} biggest wallets`}${map.dev ? ' and the dev' : ''}.`)
  if (traced === 0) lines.push('We couldn’t trace where the biggest wallets started.')
  else if (map.untraced > 0) lines.push(`We couldn’t trace where ${map.untraced} of the ${n} biggest wallets started.`)
  return lines
}

/** One wallet's story for the side panel. */
export function walletLines(map: CoinMap, wallet: string, short: (a: string) => string): string[] {
  const w = map.wallets.find((x) => x.wallet === wallet)
  if (!w) return []
  const name = (a: string) => (a === map.dev ? 'the dev' : short(a))
  const out: string[] = []
  if (w.gotPct > 0) out.push(`The dev sent it ${pctText(w.gotPct)} of supply.`)
  if (w.source) out.push(`Its first SOL came from ${name(w.source)}.`)
  const started = map.groups.find((g) => g.source === wallet)
  if (started) out.push(`It sent the first SOL to ${started.members.map(name).join(', ')}.`)
  return out.length ? out : ['No ties found.']
}

export interface Share {
  key: 'pool' | 'locked' | 'dev' | 'top' | 'programs' | 'rest'
  name: string
  pct: number
}

/** The whole supply as one strip. What no list shows is everyone else. */
export function supplyShares(map: CoinMap): Share[] {
  const { pool, locked, dev, programs } = map.supply
  const top = topPct(map)
  const rest = Math.max(0, 100 - pool - locked - dev - programs - top)
  const all: Share[] = [
    { key: 'pool', name: map.poolName, pct: pool },
    { key: 'locked', name: 'Locked', pct: locked },
    { key: 'dev', name: 'The dev', pct: dev },
    { key: 'top', name: `Top ${Math.min(TOP, map.wallets.length)} wallets`, pct: top },
    { key: 'programs', name: 'Other programs', pct: programs },
    { key: 'rest', name: 'Everyone else', pct: rest },
  ]
  return all.filter((s) => s.pct >= 0.01)
}

/* ---------- drawing ---------- */

export interface Spot {
  id: string
  kind: 'dev' | 'wallet' | 'lock' | 'source'
  x: number
  y: number
  r: number
}

export interface Tie {
  a: string
  b: string
  why: 'coins' | 'sol' | 'lock'
}

export const LOCK_ID = 'lock'

export function mapTies(map: CoinMap, devLockPct: number): Tie[] {
  const out: Tie[] = []
  if (map.dev) {
    for (const w of map.wallets) if (w.gotPct > 0) out.push({ a: map.dev, b: w.wallet, why: 'coins' })
    if (devLockPct > 0) out.push({ a: map.dev, b: LOCK_ID, why: 'lock' })
  }
  for (const g of map.groups) for (const m of g.members) out.push({ a: g.source, b: m, why: 'sol' })
  return out
}

const GAP = 7

/**
 * Places every wallet as a circle whose area is its share, the dev in the
 * middle, tied wallets pulled together. The same coin always gives the same
 * picture: there is no randomness.
 */
export function layoutMap(map: CoinMap, devLockPct: number, width: number, height: number): Spot[] {
  const small = Math.min(width, height)
  const shares = [...map.wallets.map((w) => w.pct), ...(map.dev && devLockPct > 0 ? [devLockPct] : [])]
  const total = shares.reduce((n, p) => n + p, 0) || 1
  const scale = Math.sqrt((0.3 * width * height) / (Math.PI * total))
  const size = (pct: number) => Math.min(Math.max(scale * Math.sqrt(pct), small * 0.02), small * 0.19)
  const spots: Spot[] = []
  const add = (id: string, kind: Spot['kind'], r: number) => {
    const turn = spots.length * 2.39996
    const far = spots.length === 0 && kind === 'dev' ? 0 : small * 0.12 * Math.sqrt(spots.length + 1)
    spots.push({ id, kind, r, x: width / 2 + Math.cos(turn) * far * (width / small), y: height / 2 + Math.sin(turn) * far })
  }
  if (map.dev) add(map.dev, 'dev', Math.max(small * 0.1, size(map.supply.dev)))
  if (map.dev && devLockPct > 0) add(LOCK_ID, 'lock', size(devLockPct))
  for (const w of map.wallets) add(w.wallet, 'wallet', size(w.pct))
  for (const g of map.groups) if (g.from === 'outside') add(g.source, 'source', small * 0.016)

  const at = new Map(spots.map((s) => [s.id, s]))
  const ties = mapTies(map, devLockPct)
  const fixed = (s: Spot) => s.kind === 'dev'
  const STEPS = 420
  for (let step = 0; step < STEPS; step++) {
    const heat = step < STEPS - 120 ? 1 - step / STEPS : 0
    if (heat > 0) {
      for (const s of spots) {
        if (fixed(s)) continue
        s.x += (width / 2 - s.x) * 0.012 * heat * (small / width)
        s.y += (height / 2 - s.y) * 0.012 * heat
      }
      for (const t of ties) {
        const [a, b] = [at.get(t.a), at.get(t.b)]
        if (!a || !b) continue
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const d = Math.hypot(dx, dy) || 1
        const pull = ((d - (a.r + b.r + small * 0.09)) / d) * 0.12 * heat
        const [pa, pb] = [fixed(a) ? 0 : pull, fixed(b) ? 0 : pull]
        a.x += dx * pa
        a.y += dy * pa
        b.x -= dx * pb
        b.y -= dy * pb
      }
    }
    for (let i = 0; i < spots.length; i++)
      for (let j = i + 1; j < spots.length; j++) {
        const [a, b] = [spots[i], spots[j]]
        const want = a.r + b.r + GAP
        let [dx, dy] = [b.x - a.x, b.y - a.y]
        let d = Math.hypot(dx, dy)
        if (d >= want) continue
        if (d < 0.01) [dx, dy, d] = [1, 0, 1]
        const push = (want - d) / d
        const share = fixed(a) ? 0 : fixed(b) ? 1 : (b.r * b.r) / (a.r * a.r + b.r * b.r)
        a.x -= dx * push * share
        a.y -= dy * push * share
        b.x += dx * push * (1 - share)
        b.y += dy * push * (1 - share)
      }
    for (const s of spots) {
      s.x = Math.min(width - s.r - 4, Math.max(s.r + 4, s.x))
      s.y = Math.min(height - s.r - 4, Math.max(s.r + 4, s.y))
    }
  }
  return spots.map((s) => ({ ...s, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10, r: Math.round(s.r * 10) / 10 }))
}
