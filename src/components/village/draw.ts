/**
 * Pixel drawing for the village: grass, roads, water, trees, houses of every
 * size, signs and pets. Everything is drawn at scene pixel size on a small
 * canvas, then scaled up without smoothing. Our own art, in the cozy
 * top-down farm look.
 */

import { petPixels, GRID, type PetMood, type PetStage } from '@/lib/pet/sprite'
import { ROOF_PAINT, type HouseDecor } from '@/lib/village/decor'
import {
  HOUSE_BASE,
  MARGIN,
  PLOT_W,
  ROAD_BOTTOM,
  ROAD_TOP,
  SCENE_H,
  plotCenter,
  type DistrictId,
  type HouseTier,
} from '@/lib/village/layout'

export type Ctx = CanvasRenderingContext2D

export const OUTLINE = '#2b1d14'
const WOOD = '#a0663a'
const WOOD_DARK = '#6e4224'
const WOOD_LIGHT = '#c98a52'
const PATH = '#d9b67c'
const PATH_EDGE = '#b8915a'
const BLUE = '#3c6fd6'
/** The site's accent, for the arrow over your own pet. */
const MARKER = '#6b2fd9'

const ROOFS: readonly [string, string][] = [
  ['#c2453a', '#8a2b25'],
  ['#4f8a5b', '#33613d'],
  ['#d08a2e', '#97601b'],
  ['#8a5bb0', '#5f3c80'],
  ['#3a8fa0', '#256673'],
]
const BODIES = ['#fff4dc', '#e4f3d2', '#ffe0c4', '#e6e4fb', '#fde3ec', '#dff1f5']

/** Grass tones per district, so each one feels like its own corner. */
const GRASS: Record<DistrictId, [string, string, string]> = {
  eggs: ['#9cc25a', '#8cb34c', '#acd068'],
  hatchlings: ['#7fbd4d', '#70ad41', '#8dcb5b'],
  growing: ['#78b84a', '#6aa83f', '#86c656'],
  almost: ['#6fae48', '#62a03d', '#7dbd55'],
  graduates: ['#66a84f', '#5a9945', '#74b75c'],
}

export function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

export function seedOf(text: string): number {
  let h = 7
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 2147483647
  return h
}

/** Winter: snow on the ground, ice on the pond, caps on trees and roofs. The game turns it on for the holidays. */
let WINTER = false
export function setWinter(on: boolean) {
  WINTER = on
}
const SNOW = '#f4f7fa'
const SNOW_SHADE = '#dfe7ef'

/** The dirt path colour on the map, snowy in winter. */
export function pathColor(): string {
  return WINTER ? '#e2d6c2' : PATH
}

function px(g: Ctx, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c
  g.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h))
}

export function grass(g: Ctx, width: number, district: DistrictId, seed: number, height = SCENE_H) {
  const [base, dark, light] = WINTER ? [SNOW, SNOW_SHADE, '#ffffff'] : GRASS[district]
  px(g, 0, 0, width, height, base)
  const r = rng(seed)
  const area = (width * height) / SCENE_H
  for (let i = 0; i < area * 3; i++) px(g, r() * width, r() * height, 1, 1, r() < 0.5 ? dark : light)
  for (let i = 0; i < area / 2.5; i++) {
    const a = r() * width
    const b = r() * height
    // In winter only a few blades of grass poke through the snow.
    const blade = WINTER ? (i % 7 === 0 ? '#9cb39a' : dark) : dark
    px(g, a, b, 1, 2, blade)
    px(g, a + 2, b, 1, 2, blade)
    px(g, a + 1, b + 1, 1, 2, light)
  }
}

export function road(g: Ctx, width: number, seed: number, stone: boolean) {
  const fill = WINTER ? (stone ? '#d9d6cf' : '#e2d6c2') : stone ? '#c9c2b4' : PATH
  const edge = WINTER ? '#c9bfae' : stone ? '#9c958a' : PATH_EDGE
  px(g, 0, ROAD_TOP, width, ROAD_BOTTOM - ROAD_TOP, fill)
  const r = rng(seed + 1)
  for (let i = 0; i < width; i += 2) {
    px(g, i, ROAD_TOP - 1 + Math.floor(r() * 2), 2, 1, edge)
    px(g, i, ROAD_BOTTOM - 1 + Math.floor(r() * 2), 2, 1, edge)
  }
  if (stone) {
    for (let x = 0; x < width; x += 10)
      for (let y = ROAD_TOP + 3; y < ROAD_BOTTOM - 2; y += 7) px(g, x + ((y / 7) % 2) * 5, y, 8, 1, '#b4ad9f')
  } else {
    for (let i = 0; i < width / 2; i++) px(g, r() * width, ROAD_TOP + 2 + r() * 22, 1, 1, WINTER ? (i % 2 ? '#ffffff' : '#cdbfa6') : '#c4a067')
  }
}

function blob(g: Ctx, cx: number, cy: number, rad: number, cols: [string, string, string, string]) {
  for (let j = -rad; j <= rad; j++)
    for (let i = -rad; i <= rad; i++) {
      const d = i * i + j * j
      if (d > rad * rad) continue
      const s = (i + j) / (rad * 2)
      px(g, cx + i, cy + j, 1, 1, d > (rad - 1) * (rad - 1) ? cols[3] : s < -0.25 ? cols[0] : s > 0.25 ? cols[2] : cols[1])
    }
}

export function tree(g: Ctx, x: number, y: number, rad: number, autumn = false) {
  px(g, x - 2, y, 5, 10, '#7a4b2a')
  px(g, x - 2, y, 1, 10, '#5a3620')
  px(g, x - 4, y + 9, 9, 2, 'rgba(0,0,0,.15)')
  const cy = y - rad + 3
  blob(g, x, cy, rad, autumn ? ['#f0b54a', '#d98a2f', '#b5651f', '#7a3f14'] : ['#6fbf4f', '#4f9a3a', '#3a7a2e', '#24521f'])
  if (!WINTER) return
  for (let j = -rad + 1; j <= -Math.floor(rad / 3); j++)
    for (let i = -rad + 1; i < rad; i++) {
      const d = i * i + j * j
      if (d > (rad - 1) * (rad - 1)) continue
      // A wavy lower edge, so it reads as snow resting on leaves.
      if (j > -rad / 2 && (i + 64) % 3 === 0) continue
      px(g, x + i, cy + j, 1, 1, j < -rad + 3 ? '#ffffff' : SNOW_SHADE)
    }
}

export function flowers(g: Ctx, width: number, seed: number, count: number, top = 158, band = 46) {
  if (WINTER) return
  const r = rng(seed + 2)
  const cols = ['#ff7aa2', '#ffd84a', '#ffffff', '#b48cff']
  for (let i = 0; i < count; i++) {
    const a = r() * width
    const b = top + r() * band
    const k = cols[i % 4]
    px(g, a, b, 1, 1, k)
    px(g, a - 1, b + 1, 1, 1, k)
    px(g, a + 1, b + 1, 1, 1, k)
    px(g, a, b + 2, 1, 1, k)
    px(g, a, b + 1, 1, 1, '#f2b33d')
    px(g, a, b + 3, 1, 2, '#4f8f33')
  }
}

export function pond(g: Ctx, cx: number, cy: number, rx: number, ry: number, t: number) {
  for (let j = -ry - 2; j <= ry + 2; j++)
    for (let i = -rx - 3; i <= rx + 3; i++)
      if ((i * i) / ((rx + 3) * (rx + 3)) + (j * j) / ((ry + 2) * (ry + 2)) <= 1) px(g, cx + i, cy + j, 1, 1, WINTER ? SNOW_SHADE : PATH_EDGE)
  if (WINTER) {
    for (let j = -ry; j <= ry; j++)
      for (let i = -rx; i <= rx; i++) {
        const e = (i * i) / (rx * rx) + (j * j) / (ry * ry)
        if (e <= 1) px(g, cx + i, cy + j, 1, 1, e > 0.8 ? '#8fbfdc' : j < -ry / 3 ? '#d6edf8' : '#c2e2f3')
      }
    for (let i = 0; i < 3; i++) px(g, cx - rx / 2 + i * (rx / 2.5), cy - 3 + (i % 2) * 6, 7 - i, 1, '#ffffff')
    return
  }
  for (let j = -ry; j <= ry; j++)
    for (let i = -rx; i <= rx; i++) {
      const e = (i * i) / (rx * rx) + (j * j) / (ry * ry)
      if (e <= 1) px(g, cx + i, cy + j, 1, 1, e > 0.8 ? '#2f78b4' : j < -ry / 2 ? '#4f9fd8' : '#4392cf')
    }
  const k = t % 2
  for (let i = 0; i < 4; i++) px(g, cx - rx / 2 + i * (rx / 3) + ((i + k) % 2) * 2, cy - 4 + (i % 2) * 7, 5, 1, '#9fd6f5')
  px(g, cx + rx / 2, cy + 2, 6, 3, '#5aa04a')
  px(g, cx + rx / 2 + 2, cy + 1, 2, 1, '#ff9bbd')
}

function hay(g: Ctx, x: number, y: number) {
  px(g, x, y, 14, 9, '#e8c35a')
  px(g, x, y, 14, 1, '#f5da84')
  for (let i = 2; i < 14; i += 4) px(g, x + i, y + 2, 1, 6, '#c9a03c')
  px(g, x, y + 9, 14, 2, 'rgba(0,0,0,.15)')
}

function lamp(g: Ctx, x: number, y: number) {
  px(g, x, y - 22, 2, 22, '#3a3a3a')
  px(g, x - 2, y - 26, 6, 5, '#3a3a3a')
  px(g, x - 1, y - 25, 4, 3, '#ffe28a')
}

/** Trees, water and little things around a street. Seeded, so a street always looks the same. */
export function decor(g: Ctx, width: number, district: DistrictId, seed: number, t: number) {
  const r = rng(seed + 3)
  for (let x = 6 + r() * 20; x < width; x += 46 + r() * 40) tree(g, x, 24 + r() * 10, 10 + Math.floor(r() * 5), district === 'almost' && r() < 0.5)
  if (district === 'eggs') for (let x = 40; x < width - 20; x += 90) hay(g, x + r() * 30, 176 + r() * 16)
  if (district === 'graduates') for (let x = MARGIN + PLOT_W; x < width - MARGIN; x += PLOT_W) lamp(g, x, ROAD_TOP - 1)
  const water = district === 'growing' || district === 'hatchlings'
  for (let x = 30 + r() * 60; x < width - (water ? 130 : 10); x += 110 + r() * 70) tree(g, x, 186 + r() * 8, 9 + Math.floor(r() * 5), district === 'almost')
  flowers(g, width, seed, Math.floor(width / 8))
  if (water) pond(g, width - 66, 184, 38, 15, t)
}

/** How tall each house size stands, for the bubble above it. */
export const TIER_HEIGHT: Record<HouseTier, number> = { nest: 22, tent: 36, cabin: 46, house: 56, big: 82, manor: 114 }

function roof(g: Ctx, cx: number, top: number, half0: number, rh: number, c1: string, c2: string) {
  for (let r = 0; r < rh; r++) {
    const half = Math.round((half0 * (r + 1)) / rh) + 1
    px(g, cx - half, top + r, half * 2, 1, WINTER && r < 3 + (r % 2) ? (r === 0 ? '#ffffff' : SNOW) : r % 4 === 3 ? c2 : c1)
    px(g, cx - half, top + r, 1, 1, OUTLINE)
    px(g, cx + half - 1, top + r, 1, 1, OUTLINE)
  }
  px(g, cx - half0 - 2, top + rh, half0 * 2 + 4, 2, OUTLINE)
}

function windowAt(g: Ctx, x: number, y: number, lit: boolean) {
  px(g, x - 1, y - 1, 10, 10, WOOD_DARK)
  px(g, x, y, 8, 8, lit ? '#ffe28a' : '#9bc7e8')
  px(g, x + 3, y, 2, 8, WOOD_DARK)
  px(g, x, y + 3, 8, 2, WOOD_DARK)
  px(g, x, y, 2, 2, '#fff6c8')
}

function door(g: Ctx, cx: number, base: number) {
  px(g, cx - 5, base - 16, 10, 16, WOOD_DARK)
  px(g, cx - 4, base - 15, 8, 15, '#8f5a32')
  px(g, cx + 2, base - 8, 1, 1, '#ffd84a')
  px(g, cx - 6, base - 17, 12, 1, OUTLINE)
}

function walls(g: Ctx, l: number, top: number, w: number, base: number, color: string, logs: boolean) {
  px(g, l + 3, base, w - 2, 3, 'rgba(0,0,0,.18)')
  px(g, l, top, w, base - top, color)
  for (let j = top + 3; j < base; j += 4) px(g, l, j, w, 1, logs ? '#8a5530' : 'rgba(0,0,0,.07)')
  px(g, l, top, 1, base - top, OUTLINE)
  px(g, l + w - 1, top, 1, base - top, OUTLINE)
  px(g, l, base - 1, w, 1, OUTLINE)
}

export interface HouseLook {
  tier: HouseTier
  variant: number
  beta: boolean
  house: boolean
  decor?: HouseDecor
}

export function roofColors(look: HouseLook): [string, string] {
  if (look.decor && look.decor.roof !== 'auto') return ROOF_PAINT[look.decor.roof]
  if (look.house) return ['#2b2b2b', '#111111']
  if (look.beta) return [BLUE, '#27489a']
  return ROOFS[look.variant % ROOFS.length]
}

/** A house standing on plot i, front at HOUSE_BASE. */
export function house(g: Ctx, i: number, look: HouseLook, t: number) {
  const cx = plotCenter(i)
  const base = HOUSE_BASE
  const [c1, c2] = roofColors(look)
  switch (look.tier) {
    case 'nest': {
      px(g, cx - 16, base - 6, 32, 7, '#c99a4a')
      for (let x = -15; x < 16; x += 3) px(g, cx + x, base - 7 + (x % 2), 2, 2, '#a87a32')
      px(g, cx - 18, base + 1, 36, 2, 'rgba(0,0,0,.15)')
      for (let j = 0; j < 14; j++) {
        const half = Math.round(Math.sin((Math.PI * (j + 1)) / 15) * 7)
        px(g, cx - half, base - 20 + j, half * 2, 1, j < 4 ? '#fffaf0' : '#f4ead6')
      }
      px(g, cx - 3, base - 15, 2, 2, look.beta ? BLUE : '#e6d2b0')
      break
    }
    case 'tent': {
      const h = 30
      for (let r = 0; r < h; r++) {
        const half = Math.round((22 * (r + 1)) / h)
        px(g, cx - half, base - h + r, half * 2, 1, r % 6 < 3 ? '#f0dca8' : '#e2c27f')
        px(g, cx - half, base - h + r, 1, 1, OUTLINE)
        px(g, cx + half - 1, base - h + r, 1, 1, OUTLINE)
      }
      for (let r = 8; r < h; r++) {
        const half = Math.round((6 * (r - 8)) / (h - 8))
        px(g, cx - half, base - h + r, half * 2, 1, '#3a2a1c')
      }
      px(g, cx - 1, base - h - 4, 2, 5, '#7a4b2a')
      px(g, cx + 1, base - h - 4 + (t % 2), 5, 3, c1)
      px(g, cx - 24, base, 48, 2, 'rgba(0,0,0,.18)')
      break
    }
    case 'cabin': {
      const w = 50
      walls(g, cx - w / 2, base - 24, w, base, WOOD, true)
      roof(g, cx, base - 44, w / 2 + 4, 20, c1, c2)
      door(g, cx, base)
      windowAt(g, cx - w / 2 + 6, base - 19, false)
      windowAt(g, cx + w / 2 - 14, base - 19, false)
      break
    }
    case 'house': {
      const w = 60
      walls(g, cx - w / 2, base - 30, w, base, '#f1e2c4', false)
      roof(g, cx, base - 54, w / 2 + 4, 24, c1, c2)
      door(g, cx, base)
      windowAt(g, cx - w / 2 + 6, base - 24, true)
      windowAt(g, cx + w / 2 - 14, base - 24, true)
      break
    }
    case 'big': {
      const w = 68
      walls(g, cx - w / 2, base - 40, w, base, '#f4e6c8', false)
      px(g, cx + 14, base - 72, 7, 14, '#9a4a3a')
      px(g, cx + 14, base - 72, 7, 2, OUTLINE)
      for (let k = 0; k < 3; k++) px(g, cx + 15 + (k % 2) * 3, base - 80 - k * 6 - (t % 2) * 2, 4, 4, 'rgba(255,255,255,.75)')
      roof(g, cx, base - 66, w / 2 + 4, 26, c1, c2)
      door(g, cx, base)
      windowAt(g, cx - w / 2 + 6, base - 34, true)
      windowAt(g, cx + w / 2 - 14, base - 34, true)
      windowAt(g, cx - w / 2 + 6, base - 18, true)
      windowAt(g, cx + w / 2 - 14, base - 18, true)
      break
    }
    case 'manor': {
      const w = 72
      walls(g, cx - w / 2, base - 44, w, base, '#efe9df', false)
      px(g, cx - w / 2 + 2, base - 44, 6, 44, '#d9d1c4')
      px(g, cx + w / 2 - 8, base - 44, 6, 44, '#d9d1c4')
      roof(g, cx, base - 70, w / 2 + 4, 26, c1, c2)
      // A small tower with a flag: it made it to PumpSwap.
      px(g, cx - 6, base - 90, 12, 22, '#efe9df')
      px(g, cx - 6, base - 90, 1, 22, OUTLINE)
      px(g, cx + 5, base - 90, 1, 22, OUTLINE)
      roof(g, cx, base - 100, 8, 10, c1, c2)
      px(g, cx, base - 112, 1, 12, OUTLINE)
      px(g, cx + 1, base - 112 + (t % 2), 7, 4, '#ffd84a')
      windowAt(g, cx - 4, base - 86, true)
      door(g, cx, base)
      for (const dx of [-w / 2 + 10, w / 2 - 18]) {
        windowAt(g, cx + dx, base - 38, true)
        windowAt(g, cx + dx, base - 20, true)
      }
      break
    }
  }
}

/** An empty plot with a sign; its text is drawn on the screen canvas. */
export function emptyPlot(g: Ctx, i: number) {
  const cx = plotCenter(i)
  const base = HOUSE_BASE
  px(g, cx - 26, base - 22, 52, 22, '#b98f5c')
  for (let y = base - 20; y < base; y += 4) px(g, cx - 25, y, 50, 1, '#a67c4a')
  for (let x = -26; x <= 26; x += 8) {
    px(g, cx + x, base - 28, 3, 10, WOOD)
    px(g, cx + x, base - 28, 3, 1, WOOD_LIGHT)
  }
  px(g, cx - 26, base - 25, 55, 2, '#b8794a')
}

/** The sign in front of each plot. Text goes on top later, at screen size. */
export function signpost(g: Ctx, i: number, wide = false) {
  const w = wide ? 46 : 32
  const x = plotCenter(i) - PLOT_W / 2 + 4
  const y = HOUSE_BASE + 2
  px(g, x + 5, y, 2, 8, WOOD_DARK)
  px(g, x, y - 11, w, 12, WOOD_DARK)
  px(g, x + 1, y - 10, w - 2, 10, WOOD_LIGHT)
  px(g, x + 1, y - 10, w - 2, 1, '#e0a86a')
}

export function signRect(i: number, wide = false): { x: number; y: number; w: number; h: number } {
  const w = wide ? 46 : 32
  return { x: plotCenter(i) - PLOT_W / 2 + 4, y: HOUSE_BASE - 9, w, h: 12 }
}

export interface PetLookLite {
  stage: PetStage
  mood: PetMood
  variant: number
  beta: boolean
}

/** A pet with its feet at (x, y), x its centre. Returns the y of its top pixel. */
export function pet(g: Ctx, look: PetLookLite, x: number, y: number, frame: 0 | 1, shadow = true): number {
  const pixels = petPixels({ stage: look.stage, mood: look.mood, variant: look.variant, frame, beta: look.beta })
  const body = BODIES[look.variant % BODIES.length]
  const ox = Math.round(x - GRID / 2)
  const oy = Math.round(y - GRID)
  if (shadow) px(g, x - 7, y - 1, 14, 2, 'rgba(0,0,0,.2)')
  let top = y
  for (const p of pixels) {
    px(g, ox + p.x, oy + p.y, 1, 1, p.ink === 'w' ? body : p.ink === 'b' ? BLUE : OUTLINE)
    top = Math.min(top, oy + p.y)
  }
  return top
}

/** The "!" bubble over a house the player can visit. */
export function bubble(g: Ctx, x: number, y: number) {
  px(g, x, y, 12, 12, OUTLINE)
  px(g, x + 1, y + 1, 10, 10, '#fff6d6')
  px(g, x + 5, y + 3, 2, 5, '#e2453a')
  px(g, x + 5, y + 9, 2, 1, '#e2453a')
  px(g, x + 4, y + 12, 4, 2, OUTLINE)
  px(g, x + 5, y + 12, 2, 1, '#fff6d6')
}

/** A small marker over the player's own pet. */
export function youMarker(g: Ctx, x: number, y: number) {
  px(g, x - 3, y, 7, 2, MARKER)
  px(g, x - 2, y + 2, 5, 1, MARKER)
  px(g, x - 1, y + 3, 3, 1, MARKER)
  px(g, x, y + 4, 1, 1, MARKER)
}

/** Where a tapped point should send the player, if it hits a house. */
export function houseHit(x: number, y: number, plots: number): number | null {
  if (y > ROAD_TOP + 4 || y < HOUSE_BASE - 80) return null
  const i = Math.floor((x - MARGIN) / PLOT_W)
  return i >= 0 && i < plots && Math.abs(x - plotCenter(i)) < 34 ? i : null
}

/** Floats over a pet that was just waved at. */
export const WAVE_HEART: Art = {
  rows: ['HH.HH', 'HHHHH', '.HHH.', '..H..'],
  colors: { H: '#e2453a' },
}

interface Art {
  rows: string[]
  colors: Record<string, string>
}

/** Hats, drawn centred with their bottom row on the pet's head. */
export const HAT_ART: Record<string, Art> = {
  cap: { rows: ['..BBBB....', '.BBWBBB...', '.BBBBBBBBB'], colors: { B: BLUE, W: '#ffffff' } },
  flower: { rows: ['.P.P.', 'PPYPP', '.P.P.', '..G..'], colors: { P: '#ff7aa2', Y: '#ffd84a', G: '#4f8f33' } },
  bow: { rows: ['RR.RR', 'RRKRR', 'RR.RR'], colors: { R: '#e2453a', K: '#8a2b25' } },
  beanie: { rows: ['...W...', '..GGG..', '.GGGGG.', 'GGGGGGG', 'LLLLLLL'], colors: { W: '#ffffff', G: '#4f8a5b', L: '#8fc79a' } },
  party: { rows: ['...Y...', '...P...', '..PYP..', '..PPP..', '.PYPYP.', 'PPPPPPP'], colors: { Y: '#ffd84a', P: '#b48cff' } },
  straw: { rows: ['...SSSS...', '..SSSSSS..', '..RRRRRR..', 'SSSSSSSSSS'], colors: { S: '#e8c35a', R: '#e2453a' } },
  crown: { rows: ['Y.Y.Y.Y', 'YYYYYYY', 'YRYBYRY', 'YYYYYYY'], colors: { Y: '#ffd84a', R: '#e2453a', B: BLUE } },
  og: {
    rows: ['.GGGGGGGGG.', '.GKKKGKKKG.', '.GKGKGKGGG.', '.GKGKGKGKG.', '.GKKKGKKKG.', '.BBBBBBBBB.', 'GGGGGGGGGGG'],
    colors: { G: '#ffc83d', K: '#2b1d14', B: '#e2453a' },
  },
  bear: { rows: ['.FF.....FF.', 'FLLF...FLLF', 'FLLFFFFFLLF', '.FFFFFFFFF.'], colors: { F: '#9b3a2e', L: '#eba585' } },
  grad: { rows: ['....K....', '..KKKKK..', 'KKKKKKKKK', '..DDDDD.Y', '..DDDDD.Y'], colors: { K: '#4a5590', D: '#343c6b', Y: '#ffd84a' } },
}

/** Lost items lying on the road. */
export const ITEM_ART: Record<string, Art> = {
  hat: { rows: ['..RRR..', '.RRRRR.', 'RRRRRRR'], colors: { R: '#e2453a' } },
  scarf: { rows: ['BWBWBWB', 'BWBWBWB', '.....WB', '.....BW'], colors: { B: BLUE, W: '#ffffff' } },
  ball: { rows: ['.RRR.', 'RRWRR', 'WWWWW', 'RRWRR', '.RRR.'], colors: { R: '#e2453a', W: '#ffffff' } },
  sock: { rows: ['RR..', 'WW..', 'RR..', 'WWWW', 'RRRR'], colors: { R: '#e2453a', W: '#ffffff' } },
  bone: { rows: ['W.....W', 'WWWWWWW', 'W.....W'], colors: { W: '#fffaf0' } },
}

/** The pixels of a piece of art centred on x with its bottom row at y, outline first. */
export function artPixels(a: Art, x: number, y: number, outline = true): { x: number; y: number; c: string }[] {
  const w = Math.max(...a.rows.map((r) => r.length))
  const ox = Math.round(x - w / 2)
  const oy = y - a.rows.length + 1
  const edge: { x: number; y: number; c: string }[] = []
  const fill: { x: number; y: number; c: string }[] = []
  a.rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) {
      if (r[i] === '.') continue
      fill.push({ x: ox + i, y: oy + j, c: a.colors[r[i]] ?? OUTLINE })
      if (outline) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) edge.push({ x: ox + i + dx, y: oy + j + dy, c: OUTLINE })
    }
  })
  return [...edge, ...fill]
}

/** Draw pixel art centred on x with its bottom row at y. */
export function art(g: Ctx, a: Art, x: number, y: number, outline = true) {
  for (const p of artPixels(a, x, y, outline)) px(g, p.x, p.y, 1, 1, p.c)
}

/** A small acorn, for the counter. */
export function acorn(g: Ctx, x: number, y: number) {
  art(g, { rows: ['.KKK.', 'KKKKK', '.BBB.', '.BBB.', '..B..'], colors: { K: '#6e4224', B: '#c98a52' } }, x, y)
}

/** Top of the creator's garden across the road from plot i. */
export const GARDEN_TOP = 157

/** The creator's touches: a fenced garden across the road and one thing by the house. */
const WALL_HALF: Record<HouseTier, number> = { nest: 16, tent: 22, cabin: 25, house: 30, big: 34, manor: 36 }

export function yard(g: Ctx, i: number, d: HouseDecor, t: number, tier: HouseTier) {
  const cx = plotCenter(i)
  const top = GARDEN_TOP
  if (d.garden !== 'none') {
    px(g, cx - 20, top + 1, 40, 14, '#8a5a34')
    for (let y = top + 3; y < top + 15; y += 4) px(g, cx - 19, y, 38, 1, '#6e4426')
    for (let k = 0; k < 5; k++) {
      const x = cx - 16 + k * 8
      for (const y of [top + 4, top + 10]) {
        switch (d.garden) {
          case 'flowers': {
            const c = ['#ff7a9c', '#ffd84a', '#ffffff', '#b98cff', '#ff9a4a'][(k + (y >> 2)) % 5]
            px(g, x + 1, y + 1, 1, 3, '#3f8a3a')
            px(g, x, y - 1, 3, 3, c)
            px(g, x + 1, y, 1, 1, '#ffe9a0')
            break
          }
          case 'pumpkins':
            px(g, x + 1, y - 1, 1, 2, '#3f8a3a')
            px(g, x - 1, y, 5, 4, '#e07a1f')
            px(g, x + 1, y, 1, 4, '#b85c12')
            px(g, x - 1, y + 3, 5, 1, OUTLINE)
            break
          case 'sunflowers':
            px(g, x + 1, y - 3, 1, 6, '#3f8a3a')
            px(g, x - 1, y - 6, 5, 5, '#ffd23a')
            px(g, x, y - 5, 3, 3, '#7a4a1e')
            break
          case 'mushrooms':
            px(g, x + 1, y + 1, 2, 3, '#f4ead6')
            px(g, x - 1, y - 1, 6, 3, k % 2 ? '#d83a3a' : '#c98a52')
            px(g, x, y - 1, 1, 1, '#ffffff')
            px(g, x + 3, y, 1, 1, '#ffffff')
            break
        }
      }
    }
  }
  if (d.fence !== 'none') {
    const l = cx - 24
    const r = cx + 23
    const b = top + 18
    if (d.fence === 'hedge') {
      for (const [x, y, w, h] of [[l, top - 2, 48, 4], [l, top - 2, 4, 22], [r - 3, top - 2, 4, 22], [l, b - 2, 18, 4], [r - 17, b - 2, 18, 4]]) {
        px(g, x, y, w, h, '#3f7f3a')
        for (let k = 0; k < w; k += 3) px(g, x + k, y, 1, 1, '#5aa04f')
      }
    } else {
      const post = d.fence === 'white' ? '#f6f1e6' : WOOD
      const rail = d.fence === 'white' ? '#d9d1c4' : WOOD_DARK
      for (const y of [top, b]) px(g, l, y, r - l + 1, 1, rail)
      px(g, l, top, 1, b - top, rail)
      px(g, r, top, 1, b - top, rail)
      for (let x = l; x <= r; x += 4) {
        if (x > cx - 7 && x < cx + 6) continue // a gap to walk in
        px(g, x, top - 3, 2, 5, post)
        px(g, x, b - 3, 2, 5, post)
      }
      for (let y = top; y <= b; y += 4) {
        px(g, l - 1, y - 2, 2, 4, post)
        px(g, r - 1, y - 2, 2, 4, post)
      }
    }
  }
  // Just past the wall, but not onto the next plot's sign.
  const x = cx + Math.min(WALL_HALF[tier] + 6, 37)
  const base = HOUSE_BASE
  switch (d.extra) {
    case 'mailbox':
      px(g, x, base - 8, 1, 8, WOOD_DARK)
      px(g, x - 3, base - 13, 7, 5, BLUE)
      px(g, x - 3, base - 13, 7, 1, OUTLINE)
      px(g, x + 4, base - 15 + (t % 2), 1, 4, '#d83a3a')
      break
    case 'lamp':
      lamp(g, x, base)
      break
    case 'bench':
      px(g, x - 6, base - 6, 12, 2, WOOD)
      px(g, x - 6, base - 10, 12, 2, WOOD_LIGHT)
      px(g, x - 5, base - 4, 1, 4, WOOD_DARK)
      px(g, x + 4, base - 4, 1, 4, WOOD_DARK)
      break
    case 'well':
      px(g, x - 5, base - 7, 10, 7, '#9a9a9a')
      for (let k = 0; k < 10; k += 3) px(g, x - 5 + k, base - 7, 2, 2, '#bdbdbd')
      px(g, x - 5, base - 7, 10, 1, OUTLINE)
      px(g, x - 5, base - 16, 1, 9, WOOD_DARK)
      px(g, x + 4, base - 16, 1, 9, WOOD_DARK)
      px(g, x - 7, base - 18, 14, 3, '#c2453a')
      break
  }
}

/** Colours of the flowers guests leave; which is which is fixed per house. */
export const GUEST_FLOWERS = ['#ff7a9c', '#ffd84a', '#ffffff', '#b98cff', '#ff9a4a', '#7ad0ff'] as const

/** Flowers guests left today, lying on the road at the door of plot i. */
export function guestFlowers(g: Ctx, i: number, colors: readonly string[]) {
  const cx = plotCenter(i)
  colors.forEach((c, k) => {
    const x = cx - 12 - k * 4 // left of where a visitor stands at the door
    const y = ROAD_TOP + 4 + (k % 2) * 3
    px(g, x + 1, y + 2, 1, 3, '#3f8a3a')
    px(g, x, y + 3, 1, 1, '#3f8a3a')
    px(g, x, y, 3, 3, c)
    px(g, x + 1, y + 1, 1, 1, '#ffe9a0')
    px(g, x - 1, y + 1, 1, 1, OUTLINE)
    px(g, x + 3, y + 1, 1, 1, OUTLINE)
  })
}

/** Flag colours for a house-warming. */
export const BUNTING = ['#e4572e', '#ffd84a', '#4a90d9', '#5bb35b', '#d65db1'] as const

/** House-warming flags strung over plot i's house, `h` tall; they flutter with t. */
export function bunting(g: Ctx, i: number, h: number, t: number) {
  const cx = plotCenter(i)
  const y0 = HOUSE_BASE - h - 7
  for (let k = 0; k < 7; k++) {
    const x = cx - 17 + k * 5
    const y = y0 + Math.round(Math.sin((Math.PI * (k + 0.5)) / 7) * 3)
    px(g, x, y, 5, 1, '#5a3a20')
    const c = BUNTING[(i + k) % BUNTING.length]
    const flap = (t + k) % 2
    px(g, x + 1, y + 1, 3, 1, c)
    px(g, x + 1 + flap, y + 2, 2 - flap, 1, c)
    px(g, x + 2, y + 3, 1, 1, c)
  }
}

/** Bulb colours for the holiday lights. */
const BULBS = ['#ff5a5a', '#ffd84a', '#6fd36f', '#5aa8ff', '#ff9af0'] as const
const BULB_OFF = '#6b5a4a'

function bulb(g: Ctx, x: number, y: number, k: number, t: number, size: number) {
  // Each bulb rests one beat in three, at its own time, so the string twinkles.
  px(g, x, y, size, size, (t + k) % 3 === 0 ? BULB_OFF : BULBS[k % BULBS.length])
}

/** Where the eaves are, per house size: y above HOUSE_BASE and half the width. */
const EAVES: Partial<Record<HouseTier, { up: number; half: number }>> = {
  cabin: { up: 24, half: 27 },
  house: { up: 30, half: 32 },
  big: { up: 40, half: 36 },
  manor: { up: 44, half: 38 },
}

/** A string of holiday lights on plot i's house. */
export function lights(g: Ctx, i: number, tier: HouseTier, t: number, size = 2) {
  const cx = plotCenter(i)
  const base = HOUSE_BASE
  if (tier === 'nest') {
    for (let k = 0; k < 8; k++) bulb(g, cx - 15 + k * 4, base - 9 + (k % 2), k, t, size)
    return
  }
  if (tier === 'tent') {
    for (let r = 4, k = 0; r < 30; r += 5, k++) {
      const half = Math.round((22 * (r + 1)) / 30)
      bulb(g, cx - half - 1, base - 30 + r, k, t, size)
      bulb(g, cx + half - 1, base - 30 + r, k + 3, t, size)
    }
    return
  }
  const e = EAVES[tier]
  if (!e) return
  const n = Math.floor((e.half * 2) / 5)
  for (let k = 0; k <= n; k++) {
    const x = cx - e.half + k * 5
    const sag = Math.round(Math.sin((Math.PI * (k % 4)) / 4) * 2)
    px(g, x, base - e.up + sag, 5, 1, '#3a2a1c')
    bulb(g, x, base - e.up + sag + 1, k, t, size)
  }
}

/** Falling snow over the whole screen, in screen pixels. `ms` drives it; size is the flake's pixel. */
export function snow(g: Ctx, w: number, h: number, ms: number, size = 2) {
  // A cool frost over everything, then the flakes.
  g.fillStyle = 'rgba(225,235,255,.16)'
  g.fillRect(0, 0, w, h)
  const n = Math.round((w * h) / 3200)
  for (let k = 0; k < n; k++) {
    const r1 = ((k * 2654435761) >>> 0) / 4294967296
    const r2 = ((k * 40503 + 7919) % 1000) / 1000
    const speed = 14 + r2 * 22
    const y = (r1 * h + (ms / 1000) * speed) % (h + 8) - 4
    const x = (r2 * w + Math.sin(ms / 1400 + k) * 6 + w) % w
    const s = k % 4 === 0 ? size + 2 : size
    px(g, Math.round(x) + 1, Math.round(y) + 1, s, s, 'rgba(60,80,120,.32)')
    px(g, Math.round(x), Math.round(y), s, s, k % 3 === 0 ? 'rgba(255,255,255,.8)' : '#ffffff')
  }
}

/** Where bursts go off around a party house: offsets from its door, in scene pixels. */
const BURSTS = [
  [-33, -92],
  [31, -78],
  [-20, -58],
  [36, -104],
] as const
const BURST_MS = 1700

/** Fireworks around (cx, base), in the drawing's own pixels. Each burst opens, falls a little and fades. */
export function fireworks(g: Ctx, cx: number, base: number, ms: number, k = 1) {
  BURSTS.forEach(([dx, dy], b) => {
    const at = ms + b * 430
    const p = (at % BURST_MS) / BURST_MS
    if (p > 0.85) return
    const x0 = cx + dx * k
    const y0 = base + dy * k
    const r = (3 + 17 * Math.sqrt(p)) * k
    const color = BUNTING[(b + Math.floor(at / BURST_MS)) % BUNTING.length]
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      const fall = p * p * 8 * k
      const x = Math.round(x0 + Math.cos(a) * r)
      const y = Math.round(y0 + Math.sin(a) * r + fall)
      // Sparks go out one by one near the end.
      if (p > 0.6 && (i * 7 + b) % 5 < (p - 0.6) * 20) continue
      px(g, x, y, 3 * k, 3 * k, i % 2 ? '#ffb52e' : color)
      if (p < 0.5) px(g, x0 + Math.cos(a) * r * 0.55, y0 + Math.sin(a) * r * 0.55 + fall, 2 * k, 2 * k, color)
    }
  })
}

/** Paper falling over the whole screen, in screen pixels. */
export function confetti(g: Ctx, w: number, h: number, ms: number) {
  for (let k = 0; k < 70; k++) {
    const r1 = ((k * 2654435761) >>> 0) / 4294967296
    const r2 = ((k * 40503 + 7919) % 1000) / 1000
    const y = (r1 * h + (ms / 1000) * (22 + r2 * 26)) % (h + 12) - 6
    const x = (r2 * w + Math.sin(ms / 700 + k) * 9 + w) % w
    const flat = Math.floor(ms / 220 + k) % 2
    px(g, x, y, flat ? 6 : 4, flat ? 3 : 6, BUNTING[k % BUNTING.length])
  }
}
