/**
 * The Village Post: one edition per UTC day, written only from things that
 * happened. Pure, so the server and tests share it.
 *
 * A story is a milestone: the first time a coin reaches a district further
 * along than any it reached before (a new egg, a hatch, Growing, Almost,
 * a graduation). Curves move back and forth around a line, so going back and
 * coming again is not news. Today's Most loved board and the house with the
 * most flowers close the page.
 */

import { DISTRICTS, type DistrictId } from './layout'

export interface VillageEvent {
  slug: string
  ticker: string
  /** Null when the coin is new to the village. */
  from: DistrictId | null
  to: DistrictId
  at: number
}

export interface Story {
  slug: string
  ticker: string
  to: DistrictId
  text: string
}

export interface Ranked {
  slug: string
  ticker: string
  count: number
}

export interface Edition {
  day: number
  headline: string
  stories: Story[]
  loved: Ranked[]
  flowers: Ranked | null
  /** The weekly bear gave up that day. */
  bear?: { n: number; hp: number; pets: number; by: string }
}

const ORDER: readonly DistrictId[] = DISTRICTS.map((d) => d.id)
const rank = (d: DistrictId) => ORDER.indexOf(d)
const isDistrict = (v: unknown): v is DistrictId => typeof v === 'string' && (ORDER as readonly string[]).includes(v)

export interface PlacedCoin {
  slug: string
  ticker: string
  district: DistrictId
}

/**
 * Compare each coin with the furthest district it ever reached (`best`).
 * Returns the milestones and the new values to store in `best`.
 */
export function milestones(
  best: Record<string, unknown>,
  coins: readonly PlacedCoin[],
  at: number,
): { events: VillageEvent[]; updates: Record<string, DistrictId> } {
  const events: VillageEvent[] = []
  const updates: Record<string, DistrictId> = {}
  for (const c of coins) {
    const prev = best[c.slug]
    const from = isDistrict(prev) ? prev : null
    if (from !== null && rank(c.district) <= rank(from)) continue
    events.push({ slug: c.slug, ticker: c.ticker, from, to: c.district, at })
    updates[c.slug] = c.district
  }
  return { events, updates }
}

/** A stored event, or null when it isn't one. */
export function cleanEvent(raw: unknown): VillageEvent | null {
  const v = typeof raw === 'string' ? safeParse(raw) : raw
  if (!v || typeof v !== 'object') return null
  const e = v as Record<string, unknown>
  if (typeof e.slug !== 'string' || !e.slug || typeof e.ticker !== 'string' || !e.ticker || /[<>]/.test(e.ticker)) return null
  if (!isDistrict(e.to) || (e.from !== null && !isDistrict(e.from))) return null
  const at = Number(e.at)
  return { slug: e.slug, ticker: e.ticker.slice(0, 10), from: e.from as DistrictId | null, to: e.to, at: Number.isFinite(at) ? at : 0 }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}

/** `direct`: the coin came to the village at this stage, so it didn't get there today. */
function storyText(t: string, to: DistrictId, isNew: boolean, direct: boolean): string {
  if (direct && to !== 'eggs') return `${t} moved into the village${ALREADY[to]}.`
  switch (to) {
    case 'graduates':
      return `${t} graduated to PumpSwap. Its pet got the crown.`
    case 'almost':
      return `${t} reached Almost: three quarters of its curve sold.`
    case 'growing':
      return `${t} moved to Growing: a quarter of its curve sold.`
    case 'hatchlings':
      return isNew ? `${t} moved in and hatched the same day: it's live on pump.fun.` : `${t} hatched: it's live on pump.fun.`
    case 'eggs':
      return `${t} moved into Eggs. A new coin page, not launched yet.`
  }
}

const ALREADY: Record<Exclude<DistrictId, 'eggs'>, string> = {
  hatchlings: ', live on pump.fun',
  growing: ' with a quarter of its curve sold',
  almost: ' with three quarters of its curve sold',
  graduates: ', already on PumpSwap',
}

const HEADLINE: Record<DistrictId, (t: string) => string> = {
  graduates: (t) => `${t} graduated to PumpSwap`,
  almost: (t) => `${t} is almost there`,
  growing: (t) => `${t} moved to Growing`,
  hatchlings: (t) => `${t} hatched on pump.fun`,
  eggs: (t) => `A new egg in the village: ${t}`,
}

const PLURAL: Record<DistrictId, string> = {
  graduates: 'graduated to PumpSwap',
  almost: 'reached Almost',
  growing: 'moved to Growing',
  hatchlings: 'hatched on pump.fun',
  eggs: 'new eggs moved in',
}

export function tickerOf(t: string): string {
  return `$${t.replace(/^\$/, '').toUpperCase()}`
}

/** Put a day's events, Most loved and flowers together. */
export function buildEdition(
  day: number,
  events: readonly VillageEvent[],
  loved: readonly Ranked[],
  flowers: readonly Ranked[],
  bear: Edition['bear'] | null = null,
): Edition {
  // One story per coin: the furthest place it got to that day.
  const furthest = new Map<string, { e: VillageEvent; isNew: boolean }>()
  for (const e of events) {
    const seen = furthest.get(e.slug)
    const isNew = (seen?.isNew ?? false) || e.from === null
    if (!seen || rank(e.to) > rank(seen.e.to)) furthest.set(e.slug, { e, isNew })
    else seen.isNew = isNew
  }
  const top = [...furthest.values()].sort((a, b) => rank(b.e.to) - rank(a.e.to) || a.e.at - b.e.at)
  const direct = (e: VillageEvent) => e.from === null && e.to !== 'eggs'
  // What was reached that day leads; coins that arrived at that stage follow.
  top.sort((a, b) => Number(direct(a.e)) - Number(direct(b.e)))
  const stories = top.map(({ e, isNew }) => ({
    slug: e.slug,
    ticker: tickerOf(e.ticker),
    to: e.to,
    text: storyText(tickerOf(e.ticker), e.to, isNew, direct(e)),
  }))

  const lovedTop = loved.filter((r) => r.count > 0).slice(0, 3).map((r) => ({ ...r, ticker: tickerOf(r.ticker) }))
  const flower = [...flowers].filter((r) => r.count > 0).sort((a, b) => b.count - a.count)[0]
  const flowersTop = flower ? { ...flower, ticker: tickerOf(flower.ticker) } : null

  let headline = 'A quiet day in the village'
  if (stories.length > 0) {
    const lead = stories[0]
    const reached = top.filter(({ e }) => !direct(e))
    const same = reached.filter(({ e }) => e.to === lead.to).length
    headline =
      reached.length === 0
        ? stories.length === 1
          ? `${lead.ticker} moved into the village`
          : `${stories.length} coins moved into the village`
        : same === 1
        ? HEADLINE[lead.to](lead.ticker)
        : lead.to === 'eggs'
          ? `${same} ${PLURAL.eggs}`
          : `${lead.ticker} and ${same - 1} more ${PLURAL[lead.to]}`
  } else if (bear) {
    headline = 'The village beat the bear'
  } else if (lovedTop.length > 0) {
    headline = `${lovedTop[0].ticker} was the most loved coin`
  } else if (flowersTop) {
    headline = `${flowersTop.ticker} got the most flowers`
  }

  return { day, headline, stories, loved: lovedTop, flowers: flowersTop, ...(bear ? { bear } : {}) }
}

/** "Thursday, Dec 25, 2026" for a UTC day number. */
export function dateLine(day: number): string {
  return new Date(day * 86_400_000).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** An edition read back from storage, or null when it isn't one. */
export function cleanEdition(raw: unknown): Edition | null {
  if (!raw || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  if (typeof e.day !== 'number' || typeof e.headline !== 'string') return null
  if (!Array.isArray(e.stories) || !Array.isArray(e.loved)) return null
  return e as unknown as Edition
}

export const bearStory = (b: NonNullable<Edition['bear']>) =>
  `Bear ${b.n} gave up. ${b.pets === 1 ? 'One pet' : `${b.pets} pets`} took ${b.hp} health off it, and ${b.by} finished the job.`
