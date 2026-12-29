/** Draw the OG hat NFTs into public/nft/og: ten numbered pets in their hats, their JSON and the collection's. */

import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { HAT_ART, artPixels } from '../src/components/village/draw'
import { petPixels } from '../src/lib/pet/sprite'
import { OG_SLOTS } from '../src/lib/village/og-hat'
import { OG_PETS, type OgPet } from '../src/lib/village/og-set'

const OUT = new URL('../public/nft/og/', import.meta.url).pathname
const FILES = 'https://solborn.xyz/nft/og'
const GRID = 32
const SCALE = 32
const SIZE = GRID * SCALE
const DIGITS = ['###,#.#,#.#,#.#,###', '.#.,##.,.#.,.#.,###', '###,..#,###,#..,###', '###,..#,.##,..#,###', '#.#,#.#,###,..#,..#', '###,#..,###,..#,###', '###,#..,###,#.#,###', '###,..#,..#,.#.,.#.', '###,#.#,###,#.#,###', '###,#.#,###,..#,###']

function crc(b: Buffer): number {
  let c = ~0
  for (const x of b) {
    c ^= x
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return ~c >>> 0
}
function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(4)
  head.writeUInt32BE(body.length)
  const data = Buffer.concat([Buffer.from(type), body])
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc(data))
  return Buffer.concat([head, data, tail])
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

type Grid = string[][]
const blank = (c: string): Grid => Array.from({ length: GRID }, () => Array<string>(GRID).fill(c))
const put = (g: Grid, x: number, y: number, c: string) => {
  if (g[y]?.[x] !== undefined) g[y][x] = c
}
const FLOOR = 28

/** One pet in the hat, its number in the corner and the thing it carries beside it. */
function petGrid(pet: OgPet, n: number): Grid {
  const g = blank(pet.sky)
  for (let y = FLOOR - 1; y < GRID; y++) for (let x = 0; x < GRID; x++) g[y][x] = pet.ground
  // A dark coat needs a light face.
  const dark = rgb(pet.coat).reduce((a, b) => a + b) < 300
  for (const p of petPixels({ stage: 4, mood: pet.mood, variant: pet.variant, frame: 0 })) {
    // The pet's own ears are under the hat, and so is the Zzz of a sleeping one.
    if (p.y < 10) continue
    const inside = p.y > 10 && p.y < 20 && p.x > 5 && p.x < 17
    put(g, p.x, p.y + 7, p.ink === 'w' ? pet.coat : dark && inside ? '#FFFFFF' : '#1A1420')
  }
  for (const p of artPixels(HAT_ART.og, 11.5, 18)) put(g, p.x, p.y, p.c)
  for (const p of artPixels(pet.item, 26, FLOOR)) put(g, p.x, p.y, p.c)
  const ink = rgb(pet.sky).reduce((a, b) => a + b) > 480 ? '#1A1420' : '#FFFFFF'
  let x = 2
  for (const d of String(n)) {
    DIGITS[Number(d)].split(',').forEach((row, j) => [...row].forEach((c, i) => c === '#' && put(g, x + i, 2 + j, ink)))
    x += 4
  }
  return g
}

/** The collection's picture: the hat alone. */
function hatGrid(): Grid {
  const g = blank('#6B2FD9')
  for (const p of artPixels(HAT_ART.og, 16, 19)) put(g, p.x, p.y, p.c)
  return g
}

function picture(grid: Grid): Buffer {
  const raw = Buffer.concat(
    Array.from({ length: SIZE }, (_, y) => {
      const row = Buffer.alloc(1 + SIZE * 3)
      for (let x = 0; x < SIZE; x++) row.set(rgb(grid[Math.floor(y / SCALE)][Math.floor(x / SCALE)]), 1 + x * 3)
      return row
    }),
  )
  const head = Buffer.alloc(13)
  head.writeUInt32BE(SIZE, 0)
  head.writeUInt32BE(SIZE, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function save(file: string, name: string, description: string, png: Buffer, attributes?: object[]) {
  const image = `${FILES}/${file}.png`
  writeFileSync(`${OUT}${file}.png`, png)
  const json = {
    name,
    description,
    image,
    external_url: 'https://solborn.xyz/hats',
    ...(attributes ? { attributes } : {}),
    properties: { files: [{ uri: image, type: 'image/png' }], category: 'image' },
  }
  writeFileSync(`${OUT}${file}.json`, `${JSON.stringify(json, null, 2)}\n`)
}

mkdirSync(OUT, { recursive: true })
save('collection', 'SolBorn OG Hats', `Ten numbered hats for the first ${OG_SLOTS} players of the SolBorn village. Made for fun.`, picture(hatGrid()))
OG_PETS.forEach((pet, i) => {
  const n = i + 1
  save(
    String(n),
    `SolBorn OG Hat #${n}`,
    `${pet.name}. Hat ${n} of ${OG_SLOTS}, for one of the first ${OG_SLOTS} players of the SolBorn village, who also wears it in the game. It stays with the wallet that earned it.`,
    picture(petGrid(pet, n)),
    [
      { trait_type: 'Number', value: n },
      { trait_type: 'Name', value: pet.name },
      { trait_type: 'Coat', value: pet.coatName },
      { trait_type: 'Carries', value: pet.carries },
    ],
  )
})
