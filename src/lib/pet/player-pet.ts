/**
 * A race player's own pixel pet. Pure.
 *
 * It hatches with the player's first call or first visit to /pet. It grows
 * with races won plus days of care on /pet, and gets the crown at 50. Before
 * the player opens /pet, races won or tied feed it directly (the Fed hearts
 * drain over the following days); after, /pet's needs decide its mood.
 */

import type { PetMood, PetStage } from './sprite'
import { petVariant } from './state'

const HOUR = 60 * 60 * 1000

/** Growth (races won + days of care) to reach each stage. */
export const GROW_AT: Record<PetStage, number> = { 0: 0, 1: 0, 2: 3, 3: 8, 4: 20, 5: 50 }

export interface PlayerPetInput {
  won: number
  /** First call ever (ms); absent = no calls yet, still an egg. */
  firstAt?: number
  /** Last race won or tied (ms). */
  fedAt?: number
  /** Days the player fed or played with it on /pet. */
  careDays?: number
}

const growth = (p: PlayerPetInput) => p.won + (p.careDays ?? 0)

export interface PlayerPet {
  stage: PetStage
  mood: PetMood
  fed: number
  variant: number
  stageText: string
  moodText: string
}

export function playerPetStage(p: PlayerPetInput): PetStage {
  if (!p.firstAt) return 0
  for (const s of [5, 4, 3, 2] as const) if (growth(p) >= GROW_AT[s]) return s
  return 1
}

/** Hearts by hours since the last meal; hatching counts as one. */
export function playerFed(p: PlayerPetInput, now: number): number {
  const last = Math.max(p.firstAt ?? 0, p.fedAt ?? 0)
  if (!last) return 0
  const h = (now - last) / HOUR
  if (h < 12) return 4
  if (h < 24) return 3
  if (h < 48) return 2
  if (h < 72) return 1
  return 0
}

export function moodFromFed(fed: number): PetMood {
  if (fed >= 4) return 'happy'
  if (fed >= 2) return 'calm'
  if (fed === 1) return 'hungry'
  return 'asleep'
}

const NAMES: Record<PetStage, string> = { 0: 'Egg', 1: 'Hatchling', 2: 'Kid', 3: 'Teen', 4: 'Grown-up', 5: 'Champion' }

export function playerPet(publicId: string, p: PlayerPetInput, now: number): PlayerPet {
  const stage = playerPetStage(p)
  const fed = playerFed(p, now)
  const variant = petVariant(publicId)
  if (stage === 0) {
    return { stage, mood: 'calm', fed: 0, variant, stageText: 'Egg', moodText: 'Hatches with your first call.' }
  }
  const care = p.careDays ?? 0
  const wins =
    `${p.won} ${p.won === 1 ? 'race' : 'races'} won` + (care ? `, ${care} ${care === 1 ? 'day' : 'days'} of care` : '')
  const next = stage < 5 ? GROW_AT[(stage + 1) as PetStage] - growth(p) : 0
  const stageText =
    stage === 5 ? `${NAMES[5]} · ${wins}` : `${NAMES[stage]} · ${wins} · ${next} more to grow`
  const mood = moodFromFed(fed)
  const moodText =
    mood === 'happy'
      ? 'Well fed. Every race you win or tie is a meal.'
      : mood === 'calm'
        ? 'Could eat. Win or tie a race to feed it.'
        : mood === 'hungry'
          ? 'Hungry. It hasn’t had a win in days.'
          : 'Asleep from hunger. One win wakes it up.'
  return { stage, mood, fed, variant, stageText, moodText }
}

/** playerPet as of now. */
export function playerPetNow(publicId: string, p: PlayerPetInput): PlayerPet {
  return playerPet(publicId, p, Date.now())
}
