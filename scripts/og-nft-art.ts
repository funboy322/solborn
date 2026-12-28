/** Draw the OG hat NFTs into public/nft/og: ten numbered pictures, their JSON and the collection's. */

import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { HAT_ART, artPixels } from '../src/components/village/draw'
import { OG_SLOTS } from '../src/lib/village/og-hat'

const OUT = new URL('../public/nft/og/', import.meta.url).pathname
const FILES = 'https://solborn.xyz/nft/og'
const GRID = 25
const SCALE = 40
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

function picture(n: number | null): Buffer {
  const grid = Array.from({ length: GRID }, () => Array<string>(GRID).fill('#6B2FD9'))
  for (const p of artPixels(HAT_ART.og, 12.5, n === null ? 15 : 12)) grid[p.y][p.x] = p.c
  if (n !== null) {
    const digits = String(n).split('').map(Number)
    let x = Math.floor((GRID - (digits.length * 4 - 1)) / 2)
    for (const d of digits) {
      DIGITS[d].split(',').forEach((row, j) => [...row].forEach((c, i) => c === '#' && (grid[16 + j][x + i] = '#ffffff')))
      x += 4
    }
  }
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
    external_url: 'https://solborn.xyz/pet',
    ...(attributes ? { attributes } : {}),
    properties: { files: [{ uri: image, type: 'image/png' }], category: 'image' },
  }
  writeFileSync(`${OUT}${file}.json`, `${JSON.stringify(json, null, 2)}\n`)
}

mkdirSync(OUT, { recursive: true })
save('collection', 'SolBorn OG Hats', `Ten numbered hats for the first ${OG_SLOTS} players of the SolBorn village. Made for fun.`, picture(null))
for (let n = 1; n <= OG_SLOTS; n++) {
  save(
    String(n),
    `SolBorn OG Hat #${n}`,
    `Hat ${n} of ${OG_SLOTS}, for one of the first ${OG_SLOTS} players of the SolBorn village. Their pet wears it in the game. It stays with the wallet that earned it.`,
    picture(n),
    [{ trait_type: 'Number', value: n }],
  )
}
