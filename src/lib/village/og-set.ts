/**
 * The ten OG hats, each worn by its own pet: coat, backdrop and the thing it
 * carries. scripts/og-nft-art.ts draws them into public/nft/og and writes the
 * same words into the NFT files, so don't change one after it is minted.
 */

import type { PetMood } from '@/lib/pet/sprite'

export interface OgPet {
  /** One word, shown with the number. */
  name: string
  coat: string
  coatName: string
  sky: string
  ground: string
  mood: Exclude<PetMood, 'hungry'>
  /** Picks the marks on the coat, see marksOf(). */
  variant: number
  carries: string
  item: { rows: string[]; colors: Record<string, string> }
}

export const OG_PETS: OgPet[] = [
  {
    name: 'Early', coat: '#FFFFFF', coatName: 'White', sky: '#6B2FD9', ground: '#5523B4', mood: 'happy', variant: 0,
    carries: 'Green candle',
    item: { rows: ['..W..', 'GGGGG', 'GGGGG', 'GGGGG', 'GGGGG', 'GGGGG', '..W..', '..W..'], colors: { G: '#2FBF71', W: '#FFFFFF' } },
  },
  {
    name: 'Gardener', coat: '#BFE3A0', coatName: 'Moss', sky: '#F4D9E4', ground: '#E3B7C9', mood: 'happy', variant: 6,
    carries: 'Flower',
    item: { rows: ['.P.P.', 'PPYPP', '.P.P.', '..G..', '.GG..', '..GG.', '..G..'], colors: { P: '#FF5C8A', Y: '#FFD84A', G: '#4F8F33' } },
  },
  {
    name: 'Saver', coat: '#E0A568', coatName: 'Caramel', sky: '#2E6B4F', ground: '#22533D', mood: 'calm', variant: 0,
    carries: 'Acorn',
    item: { rows: ['..K..', '.KKK.', 'KKKKK', '.BBB.', '.BBB.', '..B..'], colors: { K: '#6E4224', B: '#D9A066' } },
  },
  {
    name: 'Sleeper', coat: '#A9B8F2', coatName: 'Dusk', sky: '#1B1F4B', ground: '#12153A', mood: 'asleep', variant: 0,
    carries: 'Lantern',
    item: { rows: ['..K..', '.K.K.', 'KKKKK', 'KYYYK', 'KYWYK', 'KYYYK', 'KKKKK'], colors: { K: '#8A6A3A', Y: '#FFC83D', W: '#FFFFFF' } },
  },
  {
    name: 'Postman', coat: '#FFE08A', coatName: 'Butter', sky: '#4BA3E3', ground: '#3787C2', mood: 'happy', variant: 18,
    carries: 'Letter',
    item: { rows: ['WWWWWWW', 'WKWWWKW', 'WWKWKWW', 'WWWRWWW', 'WWWWWWW'], colors: { W: '#FFFFFF', K: '#B9B4C6', R: '#E2453A' } },
  },
  {
    name: 'Fisher', coat: '#7FD6CF', coatName: 'Sea', sky: '#FFB37A', ground: '#F0935A', mood: 'calm', variant: 6,
    carries: 'Fish',
    item: { rows: ['..BBB..B', '.BBBBBBB', 'BWBBBBB.', '.BBBBBBB', '..BBB..B'], colors: { B: '#3D6FD6', W: '#FFFFFF' } },
  },
  {
    name: 'Baker', coat: '#F6C9B4', coatName: 'Peach', sky: '#C94F3D', ground: '#A93D2D', mood: 'happy', variant: 6,
    carries: 'Bread',
    item: { rows: ['.BBBBB.', 'BBLBLBB', 'BBBBBBB', '.CCCCC.', '.CCCCC.'], colors: { B: '#C47A34', L: '#F1C27B', C: '#E3A55C' } },
  },
  {
    name: 'Keeper', coat: '#C7C4D1', coatName: 'Stone', sky: '#F2C230', ground: '#D9A714', mood: 'calm', variant: 18,
    carries: 'Key',
    item: { rows: ['.KKK.', 'KK.KK', '.KKK.', '..K..', '..K..', '..KK.', '..K..', '..KK.'], colors: { K: '#6B2FD9' } },
  },
  {
    name: 'Rainmaker', coat: '#F2A7C3', coatName: 'Rose', sky: '#7C8B99', ground: '#66747F', mood: 'happy', variant: 0,
    carries: 'Bucket of rain',
    item: { rows: ['..GGG..', '.G...G.', 'G.....G', 'WDDDDDW', 'GWDDDWG', 'GGGGGGG', '.GGGGG.', '.GGGGG.'], colors: { G: '#C9D3DC', W: '#FFFFFF', D: '#3FA0F0' } },
  },
  {
    name: 'Last one in', coat: '#3A3542', coatName: 'Night', sky: '#D9F26B', ground: '#BCD84A', mood: 'happy', variant: 0,
    carries: 'Lost sock',
    item: { rows: ['.RRR.', '.WWW.', '.RRR.', '.WWW.', '.RRRR', '.WWWW', '.RRRR'], colors: { R: '#E2453A', W: '#FFFFFF' } },
  },
]
