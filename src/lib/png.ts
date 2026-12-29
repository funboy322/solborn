/** A PNG from a small grid of colours, each cell `scale` pixels wide. Server only; up to 16 colours. */

import { deflateSync } from 'node:zlib'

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

/** `grid[y][x]` is a #RRGGBB colour. */
export function gridPng(grid: string[][], scale: number): Buffer {
  const width = grid[0].length * scale
  const colors = [...new Set(grid.flat())]
  if (colors.length > 16) throw new Error('too many colours')
  if (width % 2) throw new Error('odd width')
  const rowBytes = 1 + width / 2
  const raw = Buffer.alloc(rowBytes * grid.length * scale)
  grid.forEach((row, y) => {
    const line = Buffer.alloc(rowBytes)
    for (let x = 0; x < width; x++) {
      const i = colors.indexOf(row[Math.floor(x / scale)])
      line[1 + (x >> 1)] |= x % 2 ? i : i << 4
    }
    for (let k = 0; k < scale; k++) line.copy(raw, (y * scale + k) * rowBytes)
  })
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(grid.length * scale, 4)
  head.set([4, 3, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('PLTE', Buffer.from(colors.map((c) => c.slice(1)).join(''), 'hex')),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
