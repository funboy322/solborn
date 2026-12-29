/**
 * What a coin's pet looks like as an NFT: the same creature as on the coin
 * page, on a coloured ground of its own. Pure.
 *
 * The picture changes with the coin's stage, so each look has its own address
 * and a wallet that keeps pictures by address still gets the new one.
 */

import { earsOf, marksOf, petInk, petPixels, type PetStage } from './sprite'
import { petVariant } from './state'

export const NFT_GRID = 32
const FLOOR = 27

/** Sky and ground. All light, so the black outline and both accents stay clear. */
const PLACES = [
  { name: 'Lavender', sky: '#D9CCF7', ground: '#C3B1EE' },
  { name: 'Blossom', sky: '#F5D9E2', ground: '#E3B5CA' },
  { name: 'Meadow', sky: '#BFE8CF', ground: '#9BD3B1' },
  { name: 'Coast', sky: '#B9DDF6', ground: '#92C5EA' },
  { name: 'Orchard', sky: '#FFD3AE', ground: '#F5B683' },
  { name: 'Wheat', sky: '#FBE59A', ground: '#EFCF66' },
  { name: 'Lime', sky: '#DDF3A0', ground: '#C2E070' },
  { name: 'Mist', sky: '#D5DCE4', ground: '#B8C3CF' },
] as const

/** Ears use the variant's first 6 values and marks the next 4, so places start after both. */
export const placeOf = (variant: number) => PLACES[Math.floor(variant / 24) % PLACES.length]

export interface NftLook {
  stage: PetStage
  beta: boolean
}

/** "4.png", or "4b.png" for one of the blue beta pets. */
export const lookFile = (look: NftLook) => `${look.stage}${look.beta ? 'b' : ''}.png`

export function parseLookFile(file: string): NftLook | null {
  const m = /^([1-5])(b?)\.png$/.exec(file)
  return m ? { stage: Number(m[1]) as PetStage, beta: m[2] === 'b' } : null
}

export function petNftGrid(slug: string, look: NftLook): string[][] {
  const variant = petVariant(slug)
  const place = placeOf(variant)
  const grid = Array.from({ length: NFT_GRID }, (_, y) => Array<string>(NFT_GRID).fill(y < FLOOR ? place.sky : place.ground))
  const ink = petInk(look.beta)
  for (const p of petPixels({ ...look, variant, mood: 'happy', frame: 0 })) grid[p.y + 7][p.x + 4] = ink[p.ink]
  return grid
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
const STAGES = ['Egg', 'Hatchling', 'Kid', 'Teen', 'Grown', 'Graduated'] as const

export function petNftJson(input: { slug: string; ticker: string; stage: PetStage; beta: number | null }) {
  const { slug, ticker, stage, beta } = input
  const variant = petVariant(slug)
  const image = `https://solborn.xyz/api/nft/pet/${slug}/${lookFile({ stage, beta: beta !== null })}`
  return {
    name: `$${ticker} pet`,
    description: `The pet of $${ticker}, a pump.fun coin with a page on SolBorn. It grows as the coin’s curve sells and gets a crown if the coin graduates, and this picture grows with it. There is one per coin, and it stays with the wallet that created the coin. Made for fun.`,
    image,
    external_url: `https://${slug}.solborn.xyz`,
    attributes: [
      { trait_type: 'Coin', value: `$${ticker}` },
      { trait_type: 'Stage', value: STAGES[stage] },
      { trait_type: 'Ears', value: capital(earsOf(variant)) },
      { trait_type: 'Marks', value: capital(marksOf(variant)) },
      { trait_type: 'Place', value: placeOf(variant).name },
      ...(beta !== null ? [{ trait_type: 'Beta pet', value: beta }] : []),
    ],
    properties: { files: [{ uri: image, type: 'image/png' }], category: 'image' },
  }
}
