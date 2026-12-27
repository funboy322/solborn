/**
 * Who stopped by the village, and who waved at whom. Server only, per UTC
 * day, kept two days:
 *
 *   vhere:<day>          hash guest → the pet it came with and the house
 *   vwave:<pet>:<day>    hash guest → the pet that waved
 *
 * A guest is a hashed network address, as in ./guests, so one connection
 * shows one pet and waves once a day, however many cookies it has.
 */

import { getRedis } from '@/lib/redis'
import { isPublicId, playerName } from '@/lib/race'
import { playerStats } from '@/lib/race-store'
import { playerPet } from '@/lib/pet/player-pet'
import { dayOf } from '@/lib/pet/state'
import { peekTama } from '@/lib/pet/tama-store'
import type { PetStage } from '@/lib/pet/sprite'
import { guestId } from './guests'
import { NEIGHBOUR_MS, NEIGHBOURS_SENT, type Neighbour, type Waves } from './neighbours'
import { OG_HAT } from './og-hat'
import { loadVillagePlayer } from './player-store'

const TTL = 2 * 24 * 60 * 60
const hereKey = (day: number) => `vhere:${day}`
const waveKey = (pet: string, day: number) => `vwave:${pet}:${day}`

interface Here extends Omit<Neighbour, 'name'> {
  at: number
}

function cleanHere(raw: unknown): Here | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Here>
  if (!isPublicId(r.id) || typeof r.slug !== 'string' || typeof r.at !== 'number') return null
  if (typeof r.stage !== 'number' || r.stage < 0 || r.stage > 5 || typeof r.variant !== 'number') return null
  return {
    id: r.id,
    slug: r.slug,
    at: r.at,
    stage: r.stage as PetStage,
    variant: r.variant,
    hat: typeof r.hat === 'string' ? r.hat : null,
    ...(typeof r.og === 'number' ? { og: r.og } : {}),
  }
}

/** This player's pet walked up to a house. Nothing happens without a hatched pet. */
export async function markHere(id: string, visitor: string, slug: string, now = Date.now()): Promise<void> {
  const tama = await peekTama(id, now)
  if (!tama) return
  const day = dayOf(now)
  const [stats, p] = await Promise.all([playerStats(id), loadVillagePlayer(id, day)])
  const pet = playerPet(id, { won: stats.won, firstAt: stats.firstAt ?? now, careDays: tama.careDays }, now)
  const here: Here = {
    id,
    slug,
    at: now,
    stage: pet.stage,
    variant: pet.variant,
    hat: p.hat,
    ...(p.hat === OG_HAT && p.og ? { og: p.og } : {}),
  }
  const tx = getRedis().multi()
  tx.hset(hereKey(day), { [await guestId(visitor, day)]: here })
  tx.expire(hereKey(day), TTL)
  await tx.exec()
}

/** Pets that stopped by in the last day, newest first, without `self`. Empty on any Redis error. */
export async function neighboursNow(self: string | null, now = Date.now()): Promise<Neighbour[]> {
  try {
    const redis = getRedis()
    const day = dayOf(now)
    const days = await Promise.all([redis.hgetall(hereKey(day)), redis.hgetall(hereKey(day - 1))])
    const seen = new Set<string>(self ? [self] : [])
    return days
      .flatMap((h) => Object.values(h ?? {}))
      .map(cleanHere)
      .filter((h): h is Here => h !== null && now - h.at < NEIGHBOUR_MS)
      .sort((a, b) => b.at - a.at)
      .filter((h) => !seen.has(h.id) && seen.add(h.id))
      .slice(0, NEIGHBOURS_SENT)
      .map(({ id, slug, stage, variant, hat, og }) => ({ id, name: playerName(id), slug, stage, variant, hat, ...(og ? { og } : {}) }))
  } catch {
    return []
  }
}

/** `from` waves at `to`. False when this guest already did today. */
export async function waveAt(from: string, to: string, visitor: string, now = Date.now()): Promise<boolean> {
  const redis = getRedis()
  const day = dayOf(now)
  const added = await redis.hsetnx(waveKey(to, day), await guestId(visitor, day), `p:${from}`)
  await redis.expire(waveKey(to, day), TTL)
  return added === 1
}

/** Who waved at this pet today and yesterday, each pet once. */
export async function wavesFor(id: string, now = Date.now()): Promise<Waves> {
  const redis = getRedis()
  const day = dayOf(now)
  const days = await Promise.all([redis.hgetall(waveKey(id, day)), redis.hgetall(waveKey(id, day - 1))])
  const from = new Set(
    days.flatMap((h) => Object.values(h ?? {})).flatMap((v) => (typeof v === 'string' && isPublicId(v.slice(2)) ? [v.slice(2)] : [])),
  )
  return { count: from.size, names: [...from].slice(0, 3).map(playerName) }
}
