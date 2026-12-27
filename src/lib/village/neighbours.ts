/**
 * Other players' pets in the village: real ones that walked up to a house in
 * the last day, standing by the last house they visited. The parts the
 * browser needs too; the Redis side is in ./neighbours-store.
 */

import type { PetStage } from '@/lib/pet/sprite'
import { plotCenter } from './layout'

export const NEIGHBOUR_MS = 24 * 60 * 60 * 1000
/** Sent to the browser, newest first. */
export const NEIGHBOURS_SENT = 60
/** Drawn in front of one house; the list under the street shows the rest. */
export const DRAWN_PER_HOUSE = 5

export interface Neighbour {
  /** The pet's public id, the same one the race board uses. */
  id: string
  name: string
  stage: PetStage
  variant: number
  hat: string | null
  /** The number on the OG hat, while it wears it. */
  og?: number
  /** The last house it visited. */
  slug: string
}

export interface Waves {
  count: number
  names: string[]
}

export const NO_WAVES: Waves = { count: 0, names: [] }

const OFFSETS = [-16, 16, 0, -32, 32]

/** Where each neighbour stands on a street: in a row just below the road. */
export function neighbourSpots(neighbours: readonly Neighbour[], street: readonly string[]): { n: Neighbour; x: number; y: number }[] {
  return street.flatMap((slug, i) =>
    neighbours
      .filter((n) => n.slug === slug)
      .slice(0, DRAWN_PER_HOUSE)
      .map((n, k) => ({ n, x: plotCenter(i) + OFFSETS[k], y: 175 })),
  )
}

/** "Quick Otter 12 and 2 others waved at you." Null when nobody did. */
export function wavesLine(w: Waves): string | null {
  if (w.count === 0) return null
  const [first] = w.names
  if (!first) return `${w.count} ${w.count === 1 ? 'pet' : 'pets'} waved at you.`
  const more = w.count - 1
  return more === 0 ? `${first} waved at you.` : `${first} and ${more} ${more === 1 ? 'other' : 'others'} waved at you.`
}
