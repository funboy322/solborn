/**
 * An OG pet as pixels, for the NFT pictures (scripts/og-nft-art.ts) and the
 * stage on /hats. Pure. Coordinates are those of the 32x32 picture.
 */

import { HAT_ART, artPixels } from '@/components/village/draw'
import { petPixels, type PetMood } from '@/lib/pet/sprite'
import type { OgPet } from './og-set'

export const OG_GRID = 32
/** The row things stand on. */
export const OG_FLOOR = 28

export interface Dot {
  x: number
  y: number
  c: string
}

const INK = '#1A1420'
const sum = (hex: string) => [1, 3, 5].reduce((t, i) => t + parseInt(hex.slice(i, i + 2), 16), 0)

export function bodyDots(pet: OgPet, mood: PetMood = pet.mood, frame: 0 | 1 = 0): Dot[] {
  // A dark coat needs a light face.
  const dark = sum(pet.coat) < 300
  return petPixels({ stage: 4, mood, variant: pet.variant, frame })
    // The pet's own ears are under the hat, and so is the Zzz of a sleeping one.
    .filter((p) => p.y >= 10 + frame)
    .map((p) => {
      const inside = p.y > 12 + frame && p.y < 20 + frame && p.x > 6 && p.x < 17
      return { x: p.x, y: p.y + 7, c: p.ink === 'w' ? pet.coat : dark && inside ? '#FFFFFF' : INK }
    })
}

export const hatDots = (): Dot[] => artPixels(HAT_ART.og, 11.5, 18)

export const itemDots = (pet: OgPet): Dot[] => artPixels(pet.item, 26, OG_FLOOR)

function light(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Black or white, whichever reads better on the worse of the pet's two colours. */
export function inkOn(pet: Pick<OgPet, 'sky' | 'ground'>): '#0A0A0A' | '#FFFFFF' {
  const worst = (ink: string) => Math.min(contrast(ink, pet.sky), contrast(ink, pet.ground))
  return worst('#0A0A0A') > worst('#FFFFFF') ? '#0A0A0A' : '#FFFFFF'
}
