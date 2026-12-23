/**
 * "Who goes further?" — the race game. Two pump.fun coins side by side; a
 * player picks the one that will sell more of its bonding curve in the next
 * RACE_HOURS. Each pick is measured from the moment it is made, so picking
 * late in a round gives no head start. Points only, no prizes.
 *
 * Pure rules and helpers live here; Redis and RPC are in race-store.ts and
 * pump/race-candidates.ts.
 */

export const ROUND_HOURS = 4
export const PAIRS_PER_ROUND = 4
export const RACE_HOURS = 24
/** Progress gaps smaller than this (percentage points) count as a tie. */
export const TIE_GAP_PP = 0.1

const HOUR = 60 * 60 * 1000

export interface RaceCoin {
  mint: string
  symbol: string
  name: string
}

export interface RacePair {
  id: string
  a: RaceCoin
  b: RaceCoin
}

export interface RaceRound {
  id: number
  opensAt: number
  closesAt: number
  pairs: RacePair[]
}

export type Side = 'a' | 'b'
export type Outcome = 'won' | 'lost' | 'tied'

export interface RacePick {
  pairId: string
  side: Side
  a: RaceCoin
  b: RaceCoin
  pickedAt: number
  endsAt: number
  startA: number
  startB: number
  /** Set once the race is settled. */
  endA?: number
  endB?: number
  settledAt?: number
  outcome?: Outcome
}

export function roundIdAt(now: number): number {
  return Math.floor(now / (ROUND_HOURS * HOUR))
}

export function roundWindow(id: number): { opensAt: number; closesAt: number } {
  const opensAt = id * ROUND_HOURS * HOUR
  return { opensAt, closesAt: opensAt + ROUND_HOURS * HOUR }
}

export function pairId(roundId: number, index: number): string {
  return `${roundId}-${index}`
}

/** Round id from a pair id, or null when the id is malformed. */
export function roundOfPair(id: unknown): number | null {
  if (typeof id !== 'string') return null
  const m = id.match(/^(\d{1,9})-(\d)$/)
  return m ? Number(m[1]) : null
}

export function isSide(v: unknown): v is Side {
  return v === 'a' || v === 'b'
}

/** Who won a pick, from each coin's curve progress at the start and the end. */
export function outcomeOf(side: Side, startA: number, startB: number, endA: number, endB: number): Outcome {
  const gainA = endA - startA
  const gainB = endB - startB
  if (Math.abs(gainA - gainB) < TIE_GAP_PP) return 'tied'
  const winner: Side = gainA > gainB ? 'a' : 'b'
  return winner === side ? 'won' : 'lost'
}

/**
 * Market cap in SOL that a standard pump.fun curve (30 SOL and 1,073M tokens
 * virtual, 793.1M for sale, 1B supply) has at this much progress.
 */
export function standardCapAt(progressPct: number): number {
  const sold = (progressPct / 100) * 793.1e12
  const vToken = 1073e12 - sold
  return (1e15 * 30 * 1073e12) / (vToken * vToken)
}

/**
 * True when a coin's market cap matches what a standard SOL curve would show
 * at its progress. Coins quoted in other tokens or on custom curves fail, and
 * their progress isn't comparable with the rest.
 */
export function looksStandard(progressPct: number, marketCapSol: number | null): boolean {
  if (marketCapSol === null || !Number.isFinite(marketCapSol)) return false
  const expected = standardCapAt(progressPct)
  return Math.abs(marketCapSol - expected) / expected < 0.03
}

/** Plain short names only: no links, no control characters, nothing huge. */
export function cleanCoinText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.replace(/\s+/g, ' ').trim()
  if (!s || s.length > max) return null
  if (/https?:|www\.|\.com\b|[<>]/i.test(s)) return null
  if (!/^[\x20-\x7E]+$/.test(s)) return null
  return s
}

export interface Candidate extends RaceCoin {
  progressPct: number
}

/**
 * Pairs coins at similar stages: sorted by progress, neighbours race each
 * other. `flip` decides which side each coin lands on.
 */
export function makePairs(coins: Candidate[], roundId: number, count: number, flip: () => boolean): RacePair[] {
  const sorted = [...coins].sort((x, y) => x.progressPct - y.progressPct)
  const pairs: RacePair[] = []
  for (let i = 0; i + 1 < sorted.length && pairs.length < count; i += 2) {
    const [x, y] = flip() ? [sorted[i], sorted[i + 1]] : [sorted[i + 1], sorted[i]]
    pairs.push({ id: pairId(roundId, pairs.length), a: coinOnly(x), b: coinOnly(y) })
  }
  return pairs
}

function coinOnly(c: Candidate): RaceCoin {
  return { mint: c.mint, symbol: c.symbol, name: c.name }
}

const ADJECTIVES = [
  'Quiet', 'Loud', 'Lucky', 'Sleepy', 'Brave', 'Grumpy', 'Rapid', 'Patient', 'Shy', 'Bold',
  'Dizzy', 'Calm', 'Sharp', 'Fuzzy', 'Salty', 'Sunny', 'Stormy', 'Tiny', 'Giant', 'Clever',
]
const ANIMALS = [
  'Otter', 'Capybara', 'Heron', 'Badger', 'Gecko', 'Walrus', 'Lynx', 'Moth', 'Yak', 'Crab',
  'Falcon', 'Mole', 'Newt', 'Panda', 'Raven', 'Shrimp', 'Toad', 'Wombat', 'Bison', 'Koala',
]

/** A stable public name for a player, from their public id (hex). */
export function playerName(publicId: string): string {
  const n = parseInt(publicId.slice(0, 8), 16) || 0
  const adj = ADJECTIVES[n % ADJECTIVES.length]
  const animal = ANIMALS[Math.floor(n / ADJECTIVES.length) % ANIMALS.length]
  const num = Math.floor(n / (ADJECTIVES.length * ANIMALS.length)) % 100
  return `${adj} ${animal} ${num}`
}

export function isPublicId(v: unknown): v is string {
  return typeof v === 'string' && /^[a-f0-9]{16}$/.test(v)
}

export function isPlayerSecret(v: unknown): v is string {
  return typeof v === 'string' && /^[a-f0-9]{32}$/.test(v)
}

export interface PlayerStats {
  won: number
  lost: number
  tied: number
  /** First call ever (ms): the player's pet hatches then. */
  firstAt?: number
  /** Last race won or tied (ms): the pet's last meal. */
  fedAt?: number
}

/** "7 of 9 right" style score line; ties are left out of the count. */
export function scoreLine(s: PlayerStats): string {
  const called = s.won + s.lost
  if (called === 0) return s.tied > 0 ? `${s.tied} ${s.tied === 1 ? 'tie' : 'ties'} so far` : 'No calls settled yet'
  return `${s.won} of ${called} called right`
}
