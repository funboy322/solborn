/**
 * Pixel pet for a coin, drawn on a 24x24 grid: black outline on white, one
 * purple accent, like an old LCD toy. Pure: the same inputs always give the
 * same pixels, so server and client draw the same creature.
 *
 * stage 0 egg (not launched) → 1-4 grows with the bonding curve → 5 graduated.
 * variant comes from the mint, so every coin hatches its own creature.
 */

export const GRID = 24

export type PetStage = 0 | 1 | 2 | 3 | 4 | 5
export type PetMood = 'happy' | 'calm' | 'hungry' | 'asleep'

/** The first 50 beta pets were promised blue for good, so they keep it whatever the accent is. */
export const petInk = (beta = false) => ({ k: '#0A0A0A', b: beta ? '#1F4BFF' : '#6B2FD9', w: '#FFFFFF' }) as const

/** 'k' black, 'b' accent, 'w' white fill (covers what's behind). */
export type Ink = 'k' | 'b' | 'w'

export interface Pixel {
  x: number
  y: number
  ink: Ink
}

export interface PetLook {
  stage: PetStage
  mood: PetMood
  /** Any non-negative integer; the mint's hash. */
  variant: number
  /** Animation frame, 0 or 1. */
  frame: 0 | 1
  /** One of the first coins launched in beta: drawn in blue, with black accents. */
  beta?: boolean
}

/**
 * Hand-drawn outlines, one per size. Rows are filled white between the first
 * and last '#', so every shape must be convex row by row.
 */
const SHAPES: Record<'egg' | 1 | 2 | 3 | 4, string[]> = {
  egg: [
    '...####...',
    '..#....#..',
    '.#......#.',
    '.#......#.',
    '#........#',
    '#........#',
    '#........#',
    '#........#',
    '#........#',
    '.#......#.',
    '..#....#..',
    '...####...',
  ],
  1: [
    '..######..',
    '.#......#.',
    '#........#',
    '#........#',
    '#........#',
    '.#......#.',
    '..######..',
  ],
  2: [
    '...######...',
    '..#......#..',
    '.#........#.',
    '#..........#',
    '#..........#',
    '#..........#',
    '#..........#',
    '.#........#.',
    '..########..',
  ],
  3: [
    '....######....',
    '..##......##..',
    '.#..........#.',
    '#............#',
    '#............#',
    '#............#',
    '#............#',
    '#............#',
    '.#..........#.',
    '..##########..',
  ],
  4: [
    '.....######.....',
    '...##......##...',
    '..#..........#..',
    '.#............#.',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '.#............#.',
    '..############..',
  ],
}

interface Box {
  left: number
  top: number
  w: number
  h: number
}

const EARS = ['none', 'cat', 'bunny', 'antenna', 'horns', 'leaf'] as const
const MARKS = ['plain', 'spots', 'belly', 'stripe'] as const

export function earsOf(variant: number): (typeof EARS)[number] {
  return EARS[variant % EARS.length]
}

export function marksOf(variant: number): (typeof MARKS)[number] {
  return MARKS[Math.floor(variant / EARS.length) % MARKS.length]
}

class Canvas {
  private cells = new Map<string, Ink>()
  set(x: number, y: number, ink: Ink) {
    const xi = Math.round(x)
    const yi = Math.round(y)
    if (xi < 0 || yi < 0 || xi >= GRID || yi >= GRID) return
    this.cells.set(`${xi},${yi}`, ink)
  }
  get(x: number, y: number): Ink | undefined {
    return this.cells.get(`${x},${y}`)
  }
  pixels(): Pixel[] {
    return [...this.cells].map(([k, ink]) => {
      const [x, y] = k.split(',').map(Number)
      return { x, y, ink }
    })
  }
}

/** Draws a shape with its bottom row on `bottom`, centred on x = 12. */
function stamp(c: Canvas, rows: string[], bottom: number): Box {
  const w = rows[0].length
  const h = rows.length
  const left = 12 - Math.floor(w / 2)
  const top = bottom - h + 1
  rows.forEach((row, y) => {
    const first = row.indexOf('#')
    const last = row.lastIndexOf('#')
    for (let x = first; x <= last; x++) c.set(left + x, top + y, row[x] === '#' ? 'k' : 'w')
  })
  return { left, top, w, h }
}

function egg(c: Canvas, look: PetLook) {
  const box = stamp(c, SHAPES.egg, 21 - look.frame)
  // Three accent speckles inside the shell, placed by variant.
  const spots = [
    [3, 3],
    [6, 5],
    [4, 7],
    [2, 6],
    [6, 2],
    [5, 9],
  ]
  for (let i = 0; i < 3; i++) {
    const [x, y] = spots[(look.variant + i * 2) % spots.length]
    c.set(box.left + x, box.top + y, 'b')
  }
}

/** Ears sit a quarter of the way in from each side, on top of the head. */
function ears(c: Canvas, kind: (typeof EARS)[number], b: Box) {
  const inset = Math.round(b.w * 0.25)
  const lx = b.left + inset
  const rx = b.left + b.w - 1 - inset
  const t = b.top
  const mid = b.left + Math.floor(b.w / 2)
  switch (kind) {
    case 'cat':
      c.set(lx, t - 1, 'k')
      c.set(lx - 1, t - 2, 'k')
      c.set(rx, t - 1, 'k')
      c.set(rx + 1, t - 2, 'k')
      c.set(lx - 1, t - 1, 'k')
      c.set(rx + 1, t - 1, 'k')
      break
    case 'bunny':
      for (const x of [lx, rx]) for (let i = 1; i <= 4; i++) c.set(x, t - i, 'k')
      break
    case 'antenna':
      c.set(mid, t - 1, 'k')
      c.set(mid, t - 2, 'k')
      c.set(mid, t - 3, 'b')
      break
    case 'horns':
      c.set(lx, t - 1, 'k')
      c.set(lx - 1, t - 2, 'k')
      c.set(rx, t - 1, 'k')
      c.set(rx + 1, t - 2, 'k')
      break
    case 'leaf':
      c.set(mid, t - 1, 'k')
      c.set(mid + 1, t - 2, 'b')
      c.set(mid + 2, t - 2, 'b')
      c.set(mid + 2, t - 3, 'b')
      break
    case 'none':
      break
  }
}

function marks(c: Canvas, kind: (typeof MARKS)[number], b: Box) {
  const ink = (x: number, y: number) => {
    if (c.get(x, y) === 'w') c.set(x, y, 'k')
  }
  const mid = b.left + Math.floor(b.w / 2)
  switch (kind) {
    case 'spots':
      ink(b.left + 2, b.top + b.h - 4)
      ink(b.left + b.w - 3, b.top + b.h - 5)
      ink(b.left + b.w - 4, b.top + b.h - 3)
      break
    case 'belly':
      for (let x = -1; x <= 1; x++) ink(mid - 1 + x + 1, b.top + b.h - 3)
      ink(mid - 1, b.top + b.h - 2)
      ink(mid, b.top + b.h - 2)
      break
    case 'stripe':
      ink(mid - 1, b.top + 1)
      ink(mid, b.top + 1)
      ink(mid - 1, b.top + 2)
      ink(mid, b.top + 2)
      break
    case 'plain':
      break
  }
}

function face(c: Canvas, mood: PetMood, b: Box, tiny: boolean) {
  // The hatchling's body is only 7 rows: face higher up, so it doesn't read as a skull.
  const small = b.h <= 7
  const ey = small ? b.top + 2 : b.top + Math.round(b.h * 0.42)
  const inset = Math.max(2, Math.round(b.w * 0.3))
  const lx = b.left + inset
  const rx = b.left + b.w - 1 - inset
  const my = ey + (tiny ? 2 : 3)
  const mid = b.left + Math.floor(b.w / 2)
  const dotEyes = () => {
    for (const x of [lx, rx]) {
      c.set(x, ey, 'k')
      if (!tiny) c.set(x, ey - 1, 'k')
    }
  }
  switch (mood) {
    case 'happy':
      if (tiny) dotEyes()
      else
        for (const x of [lx, rx]) {
          c.set(x - 1, ey, 'k')
          c.set(x, ey - 1, 'k')
          c.set(x + 1, ey, 'k')
        }
      if (!small) {
        c.set(mid - 2, my - 1, 'k')
        c.set(mid + 1, my - 1, 'k')
      }
      c.set(mid - 1, my, 'k')
      c.set(mid, my, 'k')
      break
    case 'calm':
      dotEyes()
      c.set(mid - 1, my, 'k')
      c.set(mid, my, 'k')
      break
    case 'hungry':
      dotEyes()
      c.set(mid - 1, my, 'k')
      c.set(mid, my, 'k')
      if (!tiny) {
        c.set(mid - 1, my - 1, 'k')
        c.set(mid, my - 1, 'k')
      }
      // A drop of sweat by the right eye.
      c.set(rx + (small ? 3 : 2), ey - 2, 'b')
      c.set(rx + (small ? 3 : 2), ey - 1, 'b')
      break
    case 'asleep':
      for (const x of [lx, rx]) {
        c.set(x - 1, ey, 'k')
        c.set(x, ey, 'k')
      }
      c.set(mid - 1, my, 'k')
      break
  }
}

function crown(c: Canvas, b: Box, lift: number) {
  const x0 = b.left + Math.floor(b.w / 2) - 3
  const y = b.top - 1 - lift
  for (let i = 0; i < 6; i++) c.set(x0 + i, y, 'b')
  for (const i of [0, 2, 3, 5]) c.set(x0 + i, y - 1, 'b')
  c.set(x0, y - 2, 'b')
  c.set(x0 + 5, y - 2, 'b')
}

function zzz(c: Canvas, x: number, y: number, frame: 0 | 1) {
  const oy = frame === 1 ? -1 : 0
  const rows = ['#####', '...#.', '..#..', '.#...', '#####']
  for (const [dy, row] of rows.entries())
    for (const [dx, ch] of [...row].entries()) if (ch === '#')
    c.set(x + dx, y + dy + oy, 'k')
}

export function petPixels(look: PetLook): Pixel[] {
  const px = drawPet(look)
  if (!look.beta) return px
  const swap: Record<Ink, Ink> = { k: 'b', b: 'k', w: 'w' }
  return px.map((p) => ({ ...p, ink: swap[p.ink] }))
}

function drawPet(look: PetLook): Pixel[] {
  const c = new Canvas()
  if (look.stage === 0) {
    egg(c, look)
    return c.pixels()
  }
  const size = look.stage === 5 ? 4 : look.stage
  const asleep = look.mood === 'asleep'
  const ground = 22
  // Idle bob: on frame 1 the body sinks a pixel onto its feet. Asleep it stays still.
  const sink = look.frame === 1 && !asleep ? 1 : 0
  const shape = SHAPES[size]
  const w = shape[0].length
  const left = 12 - Math.floor(w / 2)
  // Feet first, so the body covers their tops when it sinks.
  const footIn = size === 1 ? 1 : Math.round(w * 0.22)
  for (const fx of [left + footIn, left + w - 1 - footIn - 1]) {
    c.set(fx, ground - 1, 'k')
    c.set(fx + 1, ground - 1, 'k')
  }
  const b = stamp(c, shape, ground - 2 + sink)
  if (look.stage >= 2) ears(c, earsOf(look.variant), b)
  if (look.stage >= 3) marks(c, marksOf(look.variant), b)
  face(c, look.mood, b, look.stage <= 2)
  if (look.stage === 5) {
    const kind = earsOf(look.variant)
    crown(c, b, kind === 'bunny' ? 4 : kind === 'none' ? 0 : kind === 'antenna' ? 3 : 2)
  }
  if (asleep) zzz(c, Math.min(b.left + b.w, GRID - 5), b.top - 6, look.frame)
  return c.pixels()
}

/** The pixels as an SVG string, `scale` screen pixels per grid pixel. */
export function petSvg(look: PetLook, scale = 8): string {
  const size = GRID * scale
  const color = petInk(look.beta)
  const rects = petPixels(look)
    .map((p) => `<rect x="${p.x * scale}" y="${p.y * scale}" width="${scale}" height="${scale}" fill="${color[p.ink]}"/>`)
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${rects}</svg>`
}
