/**
 * Draws the SolBorn X (Twitter) images from the same pixel pets the site uses:
 *
 *   marketing/x/avatar.png  400x400
 *   marketing/x/header.png  1500x500
 *   marketing/x/post.png    1600x900  (image for the update post)
 *
 *   npx tsx scripts/make-x-assets.tsx
 *
 * Needs network once to fetch Inter Tight from Google Fonts.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { ImageResponse } from 'next/og'
import { ogFonts, OG_FONT_FAMILY } from '../src/lib/og-font'
import { petPixels, petSvg, type PetLook, type PetStage } from '../src/lib/pet/sprite'

const INK = '#0A0A0A'
const ACCENT = '#6B2FD9'
const GREY = '#555555'

function pet(look: Partial<PetLook> & { stage: PetStage }, size: number) {
  const svg = petSvg({ mood: 'happy', variant: 3, frame: 0, ...look }, Math.max(1, Math.round(size / 24)))
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

const STAGES: { stage: PetStage; variant: number; mood: PetLook['mood']; label: string }[] = [
  { stage: 0, variant: 2, mood: 'calm', label: 'Egg' },
  { stage: 1, variant: 0, mood: 'happy', label: 'Live' },
  { stage: 2, variant: 1, mood: 'happy', label: '25%' },
  { stage: 3, variant: 3, mood: 'happy', label: '50%' },
  { stage: 4, variant: 2, mood: 'happy', label: '75%' },
  { stage: 5, variant: 4, mood: 'happy', label: 'PumpSwap' },
]

async function png(node: React.ReactElement, width: number, height: number, path: string) {
  const fonts = await ogFonts()
  const image = new ImageResponse(node, { width, height, fonts })
  writeFileSync(path, Buffer.from(await image.arrayBuffer()))
  console.log('Wrote', path)
}

/** The pet cropped to its own pixels, filled white so it stands on a coloured ground. */
function croppedPet(look: PetLook, cell: number) {
  const px = petPixels(look)
  const minX = Math.min(...px.map((p) => p.x))
  const minY = Math.min(...px.map((p) => p.y))
  const w = Math.max(...px.map((p) => p.x)) - minX + 1
  const h = Math.max(...px.map((p) => p.y)) - minY + 1
  const fill = { k: INK, b: '#FFFFFF', w: '#FFFFFF' }
  // Whatever the outside can't reach is the pet's body.
  const taken = new Set(px.map((p) => `${p.x},${p.y}`))
  const outside = new Set<string>()
  const queue: [number, number][] = [[minX - 1, minY - 1]]
  while (queue.length) {
    const [x, y] = queue.pop()!
    const key = `${x},${y}`
    if (x < minX - 1 || x > minX + w || y < minY - 1 || y > minY + h || taken.has(key) || outside.has(key)) continue
    outside.add(key)
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
  }
  for (let y = minY; y < minY + h; y++)
    for (let x = minX; x < minX + w; x++) if (!taken.has(`${x},${y}`) && !outside.has(`${x},${y}`)) px.push({ x, y, ink: 'w' })
  const rects = px
    .map((p) => `<rect x="${(p.x - minX) * cell}" y="${(p.y - minY) * cell}" width="${cell}" height="${cell}" fill="${fill[p.ink]}"/>`)
    .join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * cell}" height="${h * cell}" shape-rendering="crispEdges">${rects}</svg>`
  return { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, width: w * cell, height: h * cell }
}

function avatar() {
  // 19 px cells: the pet fills most of the circle X cuts out, clear of its edge.
  const p = croppedPet({ stage: 3, variant: 3, mood: 'happy', frame: 0 }, 19)
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: ACCENT }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.src} width={p.width} height={p.height} alt="" style={{ marginTop: 12 }} />
    </div>
  )
}

/** Six pets on a ground line, the curve bar under them filling left to right. */
function lineup(cell: number, gap: number, labelSize: number) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: STAGES.length * cell + (STAGES.length - 1) * gap }}>
      <div style={{ display: 'flex', gap }}>
        {STAGES.map((s) => (
          <div key={s.stage} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: cell }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pet(s, cell)} width={cell} height={cell} alt="" />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', height: 10, background: '#F2F2F2', marginTop: 4 }}>
        <div style={{ display: 'flex', width: '100%', background: ACCENT }} />
      </div>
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
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '0 64px 0 80px',
        background: ACCENT,
        color: '#FFFFFF',
        fontFamily: OG_FONT_FAMILY,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', marginTop: -110 }}>
        <div style={{ display: 'flex', fontSize: 92, fontWeight: 900, letterSpacing: -4, lineHeight: 0.9 }}>SOLBORN</div>
        <div style={{ display: 'flex', fontSize: 32, fontWeight: 700, marginTop: 18 }}>Memecoins that hatch.</div>
      </div>
      <div style={{ display: 'flex', background: '#FFFFFF', color: INK, padding: '28px 32px 24px' }}>{lineup(108, 10, 19)}</div>
    </div>
  )
}

function post() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 88px',
        background: '#FFFFFF',
        color: INK,
        fontFamily: OG_FONT_FAMILY,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 30 }}>
        <span style={{ fontWeight: 800 }}>solborn.xyz</span>
        <span style={{ color: ACCENT, fontWeight: 700 }}>(Beta) Launches are free</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', fontSize: 120, fontWeight: 900, letterSpacing: -5, lineHeight: 0.9 }}>
        <span>EVERY COIN</span>
        <span>HATCHES A PET</span>
      </div>
      {lineup(200, 32, 30)}
    </div>
  )
}

async function main() {
  mkdirSync('marketing/x', { recursive: true })
  await png(avatar(), 400, 400, 'marketing/x/avatar.png')
  await png(header(), 1500, 500, 'marketing/x/header.png')
  await png(post(), 1600, 900, 'marketing/x/post.png')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
