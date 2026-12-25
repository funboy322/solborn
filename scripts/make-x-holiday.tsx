/**
 * Holiday versions of the SolBorn X images, from the same pixel pets:
 *
 *   marketing/x/avatar-holiday.png  400x400   the pet in a Santa hat
 *   marketing/x/header-holiday.png  1500x500  lights, a little snow, hats on the young ones
 *
 *   npx tsx scripts/make-x-holiday.tsx
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { ImageResponse } from 'next/og'
import { ogFonts, OG_FONT_FAMILY } from '../src/lib/og-font'
import { petPixels, type PetLook, type PetStage } from '../src/lib/pet/sprite'

const INK = '#0A0A0A'
const BLUE = '#1F4BFF'
const GREY = '#555555'
const RED = '#E23B3B'
const RED_DARK = '#B82A2A'

type Cell = { x: number; y: number; c: string }

/** The pet's pixels, with a Santa hat on its head when `hat` is set (antenna and ears go under it). */
function pixels(look: PetLook, hat: boolean): Cell[] {
  const fill = { k: INK, b: BLUE, w: '#FFFFFF' }
  const px = petPixels(look).map((p) => ({ x: p.x, y: p.y, c: fill[p.ink] }))
  if (!hat) return px
  const rows = new Map<number, number[]>()
  for (const p of px) if (p.c === INK) rows.set(p.y, [...(rows.get(p.y) ?? []), p.x])
  const y0 = [...rows.keys()].sort((a, b) => a - b).find((y) => rows.get(y)!.length >= 5)!
  const a = Math.min(...rows.get(y0)!)
  const b = Math.max(...rows.get(y0)!)
  const out = px.filter((p) => p.y >= y0)
  const put = (x: number, y: number, c: string) => out.push({ x, y, c })
  // A thick white brim sits on the head.
  const l = a - 2
  const r = b + 2
  for (let x = l; x <= r; x++) put(x, y0 - 3, INK)
  for (const y of [y0 - 2, y0 - 1]) {
    put(l, y, INK)
    put(r, y, INK)
    for (let x = l + 1; x < r; x++) put(x, y, '#FFFFFF')
  }
  // The red cone, flopping to the right as it goes up.
  const base = r - l - 1
  const H = 7
  let top = { left: 0, right: 0, y: 0 }
  for (let k = 0; k < H; k++) {
    const w = Math.max(3, Math.round(base * (1 - k / (H + 1))))
    const shift = Math.round((k * k) / 7)
    const left = l + 1 + shift + Math.floor((base - w) / 2)
    const right = left + w - 1
    const y = y0 - 4 - k
    put(left, y, INK)
    put(right, y, INK)
    for (let x = left + 1; x < right; x++) put(x, y, x === right - 1 ? RED_DARK : RED)
    top = { left, right, y }
  }
  for (let x = top.left; x <= top.right; x++) put(x, top.y - 1, INK)
  // The pompom hangs off the tip.
  const px0 = top.right
  const py0 = top.y - 2
  for (let dx = 0; dx < 5; dx++) for (let dy = 0; dy < 5; dy++) {
    const edge = dx === 0 || dx === 4 || dy === 0 || dy === 4
    const corner = (dx === 0 || dx === 4) && (dy === 0 || dy === 4)
    if (!corner) put(px0 + dx, py0 + dy, edge ? INK : '#FFFFFF')
  }
  return out
}

function svgOf(cells: Cell[], cell: number, box?: { w: number; h: number; ox: number; oy: number }) {
  const minX = box ? -box.ox : Math.min(...cells.map((p) => p.x))
  const minY = box ? -box.oy : Math.min(...cells.map((p) => p.y))
  const w = box ? box.w : Math.max(...cells.map((p) => p.x)) - minX + 1
  const h = box ? box.h : Math.max(...cells.map((p) => p.y)) - minY + 1
  const rects = cells.map((p) => `<rect x="${(p.x - minX) * cell}" y="${(p.y - minY) * cell}" width="${cell}" height="${cell}" fill="${p.c}"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * cell}" height="${h * cell}" shape-rendering="crispEdges">${rects}</svg>`
  return { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, width: w * cell, height: h * cell }
}

async function png(node: React.ReactElement, width: number, height: number, path: string) {
  const fonts = await ogFonts()
  const image = new ImageResponse(node, { width, height, fonts })
  writeFileSync(path, Buffer.from(await image.arrayBuffer()))
  console.log('Wrote', path)
}

function avatar() {
  const p = svgOf(pixels({ stage: 3, variant: 3, mood: 'happy', frame: 0 }, true), 13)
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FFFFFF' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.src} width={p.width} height={p.height} alt="" style={{ marginTop: 4 }} />
    </div>
  )
}

const STAGES: { stage: PetStage; variant: number; mood: PetLook['mood']; label: string; hat: boolean }[] = [
  { stage: 0, variant: 2, mood: 'calm', label: 'Not launched', hat: false },
  { stage: 1, variant: 0, mood: 'happy', label: 'Live', hat: true },
  { stage: 2, variant: 1, mood: 'happy', label: '25%', hat: true },
  { stage: 3, variant: 3, mood: 'happy', label: '50%', hat: true },
  { stage: 4, variant: 2, mood: 'happy', label: '75%', hat: false },
  { stage: 5, variant: 4, mood: 'happy', label: 'PumpSwap', hat: false },
]

/** Lights on a sagging wire, as an SVG strip `w` wide. */
function lightsStrip(w: number) {
  const bulbs = ['#ff5a5a', '#ffd84a', '#6fd36f', BLUE, '#ff9af0']
  const parts: string[] = []
  const n = 22
  for (let k = 0; k <= n; k++) {
    const x = (k / n) * w
    const y = 14 + Math.sin((Math.PI * (k % 11)) / 11) * 26
    if (k < n) {
      const x2 = ((k + 1) / n) * w
      const y2 = 14 + Math.sin((Math.PI * ((k + 1) % 11)) / 11) * 26
      parts.push(`<line x1="${x}" y1="${y}" x2="${x2}" y2="${(k + 1) % 11 === 0 ? 14 : y2}" stroke="${INK}" stroke-width="3"/>`)
    }
    parts.push(`<rect x="${x - 6}" y="${y + 2}" width="12" height="14" fill="${bulbs[k % bulbs.length]}"/>`)
    parts.push(`<rect x="${x - 4}" y="${y - 2}" width="8" height="5" fill="${INK}"/>`)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="60" shape-rendering="crispEdges">${parts.join('')}</svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

/** A little snow: pale squares spread over the header, never over the text. */
function snowLayer(w: number, h: number) {
  const parts: string[] = []
  for (let k = 0; k < 70; k++) {
    const x = ((k * 2654435761) >>> 0) % w
    const y = 70 + (((k * 40503 + 7919) >>> 0) % (h - 90))
    if ((x < 600 && y > 100 && y < 350) || (x > 660 && x < 1450 && y > 160 && y < 380)) continue
    const s = k % 4 === 0 ? 8 : 5
    parts.push(`<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${k % 3 === 0 ? '#C9D4FF' : '#DDE3EC'}"/>`)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" shape-rendering="crispEdges">${parts.join('')}</svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

function lineup(cell: number, gap: number, labelSize: number) {
  // Every pet drawn on the same 24x30 grid (6 rows of headroom for hats), bottoms aligned.
  const unit = Math.round(cell / 24)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: STAGES.length * cell + (STAGES.length - 1) * gap }}>
      <div style={{ display: 'flex', gap, alignItems: 'flex-end' }}>
        {STAGES.map((s) => {
          const p = svgOf(pixels({ stage: s.stage, variant: s.variant, mood: s.mood, frame: 0 }, s.hat), unit, { w: 28, h: 34, ox: 0, oy: 10 })
          return (
            <div key={s.stage} style={{ display: 'flex', justifyContent: 'center', width: cell }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.src} width={p.width} height={p.height} alt="" />
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', height: 10, background: BLUE, marginTop: 4 }} />
      <div style={{ display: 'flex', gap, marginTop: 14 }}>
        {STAGES.map((s) => (
          <div key={s.stage} style={{ display: 'flex', justifyContent: 'center', width: cell, fontSize: labelSize, color: GREY }}>
            {s.label}
          </div>
        ))}
      </div>
    </div>
  )
}

function header() {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#FFFFFF', color: INK, fontFamily: OG_FONT_FAMILY }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={snowLayer(1500, 500)} width={1500} height={500} alt="" style={{ position: 'absolute', left: 0, top: 0 }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={lightsStrip(1500)} width={1500} height={60} alt="" style={{ position: 'absolute', left: 0, top: 0 }} />
      <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', padding: '30px 72px 0 80px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: -70 }}>
          <div style={{ display: 'flex', fontSize: 92, fontWeight: 900, letterSpacing: -4, lineHeight: 0.9 }}>SOLBORN</div>
          <div style={{ display: 'flex', fontSize: 32, fontWeight: 700, marginTop: 18 }}>Memecoins that hatch.</div>
          <div style={{ display: 'flex', fontSize: 24, fontWeight: 500, marginTop: 10, color: GREY }}>Happy holidays from the village.</div>
        </div>
        {lineup(112, 14, 19)}
      </div>
    </div>
  )
}

async function main() {
  mkdirSync('marketing/x', { recursive: true })
  await png(avatar(), 400, 400, 'marketing/x/avatar-holiday.png')
  await png(header(), 1500, 500, 'marketing/x/header-holiday.png')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
