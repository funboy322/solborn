/**
 * The OG hat: numbered 1 to 10, for the first ten players who sign in with a
 * wallet and help a coin's pet in the village. When they're gone, they're
 * gone. Pure rules; og-store.ts keeps who has which.
 */

import { HATS, REQUEST_ACORNS, type VillagePlayer } from './requests'

export const OG_SLOTS = 10
export const OG_HAT = 'og'

/** Has this player finished at least one request, today or before? */
export function hasHelped(p: VillagePlayer): boolean {
  return (
    p.done.length > 0 ||
    p.acorns >= REQUEST_ACORNS ||
    p.hats.some((id) => HATS.some((h) => h.id === id && !h.gift))
  )
}

/** Hand the hat over and put it on. */
export function giveOgHat(p: VillagePlayer, og: number): VillagePlayer {
  return { ...p, og, hats: p.hats.includes(OG_HAT) ? p.hats : [...p.hats, OG_HAT], hat: OG_HAT }
}

/** The hat went to the owner's other pet. */
export function dropOgHat(p: VillagePlayer): VillagePlayer {
  return { ...p, og: undefined, hats: p.hats.filter((h) => h !== OG_HAT), hat: p.hat === OG_HAT ? null : p.hat }
}

export interface OgStatus {
  taken: number
  slots: number
  /** This player's number, when they have the hat. */
  mine: number | null
  /** The wallet signed in on this browser. */
  wallet: string | null
  helped: boolean
  /** The hat the pet wears now, any hat. */
  hat: string | null
}

/** The hat as an NFT: where this browser's signed-in wallet stands. */
export type OgNftStatus =
  | { state: 'off' | 'signed-out' | 'no-number' }
  | { state: 'ready' | 'minted'; number: number; wallet: string; address: string }

export function ogPost(n: number): string {
  return `got OG hat #${n} of ${OG_SLOTS} on @solborn_xyz. my pet is wearing it`
}
