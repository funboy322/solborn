/** Draw the coin pets collection's picture and JSON into public/nft/pets. Each pet's own is made on request. */

import { mkdirSync, writeFileSync } from 'node:fs'
import { gridPng } from '../src/lib/png'
import { PET_COLLECTION_NAME } from '../src/lib/pet/pet-nft'
import { NFT_GRID, petNftGrid } from '../src/lib/pet/pet-nft-art'
import type { PetStage } from '../src/lib/pet/sprite'

const OUT = new URL('../public/nft/pets/', import.meta.url).pathname
const image = 'https://solborn.xyz/nft/pets/collection.png'

/** Four pets, from hatchling to crowned. The names only choose how they look. */
const FOUR: [string, PetStage][] = [['moss', 1], ['ember', 2], ['pixel', 4], ['comet', 5]]
const quarters = FOUR.map(([name, stage]) => petNftGrid(name, { stage, beta: false }))
const grid = Array.from({ length: NFT_GRID * 2 }, (_, y) =>
  Array.from({ length: NFT_GRID * 2 }, (_, x) => quarters[(y < NFT_GRID ? 0 : 2) + (x < NFT_GRID ? 0 : 1)][y % NFT_GRID][x % NFT_GRID]),
)

mkdirSync(OUT, { recursive: true })
writeFileSync(`${OUT}collection.png`, gridPng(grid, 16))
writeFileSync(
  `${OUT}collection.json`,
  `${JSON.stringify(
    {
      name: PET_COLLECTION_NAME,
      description:
        'Pixel pets of pump.fun coins with a page on SolBorn. One per coin, for the wallet that created it. Each one grows as its coin’s curve sells. Made for fun.',
      image,
      external_url: 'https://solborn.xyz',
      properties: { files: [{ uri: image, type: 'image/png' }], category: 'image' },
    },
    null,
    2,
  )}\n`,
)
