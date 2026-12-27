/**
 * Every coin in the village, read from Redis and the curve. Server only.
 * Cached for a minute: the village is a slow place.
 */

import { getProductMirrorsBatch, getRedis, isRedisConfigured, listRecentSubdomains } from '@/lib/redis'
import { getCoinStatsBatch } from '@/lib/pump/coin-stats-server'
import { isMintAddress } from '@/lib/mint-address'
import { petStage, petVariant, stageLabel } from '@/lib/pet/state'
import { betaNumberFromRank } from '@/lib/pet/beta'
import { HOUSE_SLUG } from '@/lib/house-coin'
import { SBORN_TOKEN_ADDRESS } from '@/lib/sborn'
import type { PetStage } from '@/lib/pet/sprite'
import { cleanDecor, decorKey, type HouseDecor } from './decor'
import { isParty } from './graduation'
import { bornTimes, graduationTimes, recordMilestones } from './news-store'
import { isWarm } from './warm'

export interface VillageCoin {
  slug: string
  ticker: string
  stage: PetStage
  stageText: string
  variant: number
  beta: boolean
  /** SolBorn's own coin. */
  house: boolean
  /** How its creator dressed up the house. */
  decor: HouseDecor
  /** Moved in less than a day ago: the house-warming is on. */
  warm: boolean
  /** Graduated less than a day ago: the party is on. */
  party: boolean
}

export interface VillageSnapshot {
  coins: VillageCoin[]
  readAt: number
}

export const CACHE_KEY = 'village:snap'
const CACHE_SECONDS = 60
const MAX_COINS = 400

export async function villageSnapshot(): Promise<VillageSnapshot> {
  if (!isRedisConfigured()) return { coins: [], readAt: Date.now() }
  const redis = getRedis()
  const hit = await redis.get<VillageSnapshot>(CACHE_KEY).catch(() => null)
  if (hit) return hit

  // Oldest first, so a coin keeps its place on its street as others arrive.
  const slugs = (await listRecentSubdomains(MAX_COINS, 0)).reverse()
  const mirrors = await getProductMirrorsBatch(slugs)
  const rows: { slug: string; ticker: string; mint: string | null }[] = []
  slugs.forEach((slug, i) => {
    const brief = mirrors[i]?.project?.memecoinBrief
    const ticker = typeof brief?.ticker === 'string' ? brief.ticker.trim().toUpperCase() : ''
    if (!ticker) return
    const ca = typeof brief?.contractAddress === 'string' ? brief.contractAddress.trim() : ''
    rows.push({ slug, ticker: ticker.slice(0, 10), mint: isMintAddress(ca) ? ca : null })
  })
  rows.unshift({ slug: HOUSE_SLUG, ticker: 'SBORN', mint: SBORN_TOKEN_ADDRESS })

  const mints = rows.map((r) => r.mint).filter((m): m is string => Boolean(m))
  const stats: Awaited<ReturnType<typeof getCoinStatsBatch>> = {}
  for (let i = 0; i < mints.length; i += 100) Object.assign(stats, await getCoinStatsBatch(mints.slice(i, i + 100)))

  const live = rows.filter((r) => r.mint && r.slug !== HOUSE_SLUG)
  const ranks = await Promise.all(live.map((r) => redis.zrank('beta:coins', r.slug).catch(() => null)))
  const beta = new Set(live.filter((_, i) => betaNumberFromRank(ranks[i]) !== null).map((r) => r.slug))

  const decors: unknown[] = []
  for (let i = 0; i < rows.length; i += 100) {
    const part = rows.slice(i, i + 100).map((r) => decorKey(r.slug))
    decors.push(...((await redis.mget<unknown[]>(...part).catch(() => part.map(() => null))) ?? []))
  }

  const coins = rows.map((r, i): VillageCoin => {
    const s = r.mint ? (stats[r.mint] ?? null) : null
    const stage = petStage(Boolean(r.mint), s)
    return {
      slug: r.slug,
      ticker: r.ticker,
      stage,
      stageText: stageLabel(stage, s),
      variant: petVariant(r.slug),
      beta: beta.has(r.slug),
      house: r.slug === HOUSE_SLUG,
      decor: cleanDecor(decors[i]),
      warm: false,
      party: false,
    }
  })
  const readAt = Date.now()
  await recordMilestones(coins, readAt)
  const [born, grads] = await Promise.all([bornTimes(), graduationTimes()])
  for (const c of coins) {
    c.warm = isWarm(born[c.slug], readAt)
    c.party = c.stage === 5 && isParty(grads[c.slug], readAt)
  }
  const snap = { coins, readAt }
  await redis.set(CACHE_KEY, snap, { ex: CACHE_SECONDS }).catch(() => {})
  return snap
}
