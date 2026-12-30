/**
 * Pixel drawing for the chart run: sky, hills, candles as blocks, the bear.
 * Our own art, in the village's look, on a small canvas scaled up unsmoothed.
 */

import * as D from '@/components/village/draw'
import { BLOCK_W, WICK_H, type Block } from '@/lib/run/level'
import { ACORN_Y, BEAR_X, CROW_Y, bearAt, blockAt, crowX, wickX, type Run } from '@/lib/run/physics'

export const VIEW_H = 190

type Ctx = D.Ctx

function px(g: Ctx, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

/** Body, light edge, dark edge, cap. */
const UP = ['#6b2fd9', '#8f5cf0', '#4a1d9e', '#b79af5'] as const
const DOWN = ['#4a3830', '#6a5246', '#33251f', '#8a7060'] as const
const START = ['#a0663a', '#c98a52', '#6e4224', '#78b84a'] as const

function sky(g: Ctx, w: number, winter: boolean) {
  const bands = winter ? ['#a9c4e4', '#bcd2ea', '#d0e0f0', '#e4edf6'] : ['#8fc8ee', '#a5d5f2', '#bfe2f5', '#dcf0f8']
  const h = VIEW_H / bands.length
  bands.forEach((c, i) => px(g, 0, i * h, w, h + 1, c))
}

function hills(g: Ctx, w: number, cam: number, winter: boolean) {
  const layers = winter
    ? [{ k: 0.12, c: '#c3d3e4', y: 92, a: 16, f: 0.021 }, { k: 0.28, c: '#dde7f0', y: 62, a: 12, f: 0.034 }]
    : [{ k: 0.12, c: '#9ed0a8', y: 92, a: 16, f: 0.021 }, { k: 0.28, c: '#7fbd6d', y: 62, a: 12, f: 0.034 }]
  layers.forEach(({ k, c, y, a, f }, n) => {
    for (let x = 0; x < w; x += 2) {
      const wx = x + cam * k
      const top = y + Math.round(Math.sin(wx * f + n) * a + Math.sin(wx * f * 2.7) * a * 0.35)
      px(g, x, VIEW_H - top, 2, top, c)
    }
    if (n === 1) {
      // Pale, so they never pass for something to jump on.
      g.globalAlpha = 0.4
      const gap = 74
      for (let i = Math.floor((cam * k) / gap) - 1; i * gap - cam * k < w + 20; i++) {
        const wx = i * gap + ((i * 37) % 30)
        const top = y + Math.sin(wx * f + n) * a + Math.sin(wx * f * 2.7) * a * 0.35
        D.tree(g, Math.round(wx - cam * k), Math.round(VIEW_H - top) - 6, 9 + (((i * 7) % 4) + 4) % 4)
      }
      g.globalAlpha = 1
    }
  })
}

function block(g: Ctx, b: Block, x: number, winter: boolean) {
  const [body, light, dark, cap] = b.lead ? START : b.up ? UP : DOWN
  const top = VIEW_H - b.h
  if (b.wick) {
    const wx = x + BLOCK_W / 2
    px(g, wx - 3, top - WICK_H - 1, 6, WICK_H + 1, D.OUTLINE)
    px(g, wx - 2, top - WICK_H, 4, WICK_H, light)
    px(g, wx + 1, top - WICK_H, 1, WICK_H, dark)
  }
  px(g, x, top - 1, BLOCK_W, b.h + 1, D.OUTLINE)
  px(g, x + 1, top, BLOCK_W - 2, b.h, body)
  px(g, x + 1, top, 3, b.h, light)
  px(g, x + BLOCK_W - 5, top, 4, b.h, dark)
  px(g, x + 1, top, BLOCK_W - 2, 3, winter ? '#ffffff' : cap)
  if (winter) for (let i = 2; i < BLOCK_W - 3; i += 5) px(g, x + i, top + 3, 3, 1 + ((i * 3) % 2), '#ffffff')
  if (b.lead) for (let y = 14; y < b.h; y += 12) px(g, x + 1, top + y, BLOCK_W - 2, 1, dark)
}

function flag(g: Ctx, x: number, base: number, t: number) {
  px(g, x, base - 44, 2, 44, D.OUTLINE)
  for (let i = 0; i < 18; i++) {
    const y = base - 43 + Math.round(Math.sin(i / 3 + t / 180) * 1.5)
    for (let j = 0; j < 10; j += 2) px(g, x + 2 + i, y + j, 1, 2, (Math.floor(i / 3) + j / 2) % 2 ? '#ffffff' : '#0a0a0a')
  }
}

const BEAR = {
  colors: { B: '#9b3a2e', L: '#d98a6a', D: '#5c1f18', K: '#1b100c', W: '#ffffff' },
  body: [
    '................BB...BB.',
    '................BBBBBBBB',
    '...BBBBBBBB....BBBBBBBBB',
    '.BBBBBBBBBBBBBBBBBWKBBB.',
    '.BBBBBBBBBBBBBBBBBKKBLLK',
    'BBBBBBBBBBBBBBBBBBBBLLLL',
    'BBBBBBBBBBBBBBBBBBBKWKWK',
    'BBBBBBBBBBBBBBBBBBBLLLL.',
    'BBBBBBBBBBBBBBBBBB......',
    '.BBBBBBBBBBBBBBBBB......',
    '.BBBBBBBBBBBBBBBB.......',
  ],
  legs: [
    ['BBBB..BBB..BBB..BBB.....', 'DD.....DD..DD....DD.....'],
    ['..BBBBB......BBBBB......', '...DDDD......DDDD.......'],
  ],
}

/** Flying left, wings up and down. */
const CROW = {
  colors: { K: '#241a38', W: '#6a579c', E: '#ffffff', O: '#f2a13a' },
  wings: [
    ['......WW.....', '.....WWW.....', '.KK.WWWW.....', 'OKEKKKKKKKK..', '..KKKKKKKKKKK', '...KKKKK.....'],
    ['.KK..........', 'OKEKKKKKKKK..', '..KKWWWKKKKKK', '...KWWWK.....', '....WWW......', '.....W.......'],
  ],
}

export interface Look {
  pet: D.PetLookLite
  hat: string | null
}

/** A puff of dust, a burst of sparks or a crow's feathers, `at` in milliseconds, x and y in the world. */
export interface Puff {
  kind: 'dust' | 'spark' | 'feathers'
  x: number
  y: number
  at: number
}
export const PUFF_MS = 320

function puff(g: Ctx, p: Puff, cam: number, t: number, winter: boolean) {
  const k = (t - p.at) / PUFF_MS
  if (k < 0 || k > 1) return
  const x = p.x - cam
  const y = VIEW_H - p.y
  const size = k < 0.5 ? 2 : 1
  if (p.kind === 'dust') {
    for (const d of [-9, -5, 5, 9]) px(g, x + d * (0.5 + k), y - 2 - Math.abs(d) * k * 0.5, size, size, winter ? '#ffffff' : '#e8d9b8')
    return
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    px(g, x + Math.cos(a) * (4 + 12 * k), y + Math.sin(a) * (4 + 12 * k), size, size, p.kind === 'feathers' ? (i % 2 ? '#241a38' : '#6a579c') : i % 2 ? '#ffd84a' : '#ffffff')
  }
}

/** Another player's run, played along with this one. */
export interface GhostView {
  look: Look
  run: Run
}

/** Where somebody's run ended today, `x` in the world. */
export interface Flag {
  x: number
  color: string
}
export const FLAG_YOURS = '#ffd84a'
export const FLAG_THEIRS = '#ffffff'
/** From the ground to the top of a flag. */
export const FLAG_H = 24

/** The solid block nearest before `x`: a run that ended in a hole is marked at its edge. */
export function flagBlock(level: readonly Block[], x: number): number {
  let i = Math.floor(x / BLOCK_W)
  for (let n = 0; n < 6 && i > 0 && (blockAt(level, i).gap || blockAt(level, i).wick); n++) i--
  return i
}

function pennant(g: Ctx, f: Flag, level: readonly Block[], cam: number, w: number, t: number) {
  const i = flagBlock(level, f.x)
  const x = wickX(i) - cam
  if (x < -20 || x > w + 20) return
  const base = VIEW_H - blockAt(level, i).h
  px(g, x - 1, base - FLAG_H, 2, FLAG_H, D.OUTLINE)
  const wave = Math.floor(t / 240) % 2
  px(g, x + 1, base - FLAG_H, 10, 7, D.OUTLINE)
  px(g, x + 1, base - FLAG_H + 1, 9 - wave, 5, f.color)
}

let ghostPaper: HTMLCanvasElement | null = null
const PAPER = 56

/** A pale pet. Drawn whole first, so the see-through parts don't add up. */
function ghost(g: Ctx, v: GhostView, cam: number, w: number) {
  const x = Math.round(v.run.x - cam)
  if (x < -20 || x > w + 20 || v.run.over === 'bear' || v.run.y < -28) return
  ghostPaper ??= Object.assign(document.createElement('canvas'), { width: PAPER, height: PAPER })
  const paper = ghostPaper.getContext('2d')!
  paper.clearRect(0, 0, PAPER, PAPER)
  const stride = Math.floor(v.run.x / STRIDE) % 2
  runner(paper, v.look, PAPER / 2, PAPER - 8, v.run.ground, stride, false)
  g.globalAlpha = 0.5
  g.drawImage(ghostPaper, x - PAPER / 2, Math.round(VIEW_H - v.run.y) - (PAPER - 8))
  g.globalAlpha = 1
}

function runner(g: Ctx, look: Look, x: number, feet: number, ground: boolean, stride: number, shadow: boolean) {
  const top = D.pet(g, look.pet, x, feet - (ground && stride ? 1 : 0), (ground ? stride : 1) as 0 | 1, shadow)
  const hat = look.hat ? D.HAT_ART[look.hat] : null
  if (hat) D.art(g, hat, x, top + 2)
}

export interface Company {
  ghosts: readonly GhostView[]
  flags: readonly Flag[]
}

/** Scene pixels between two steps of a pet, and of the bear. */
const STRIDE = 14
const BEAR_STRIDE = 11

/** One frame. `t` is milliseconds. */
export function drawRun(
  g: Ctx,
  w: number,
  level: readonly Block[],
  r: Run,
  look: Look,
  bearY: number,
  puffs: readonly Puff[],
  t: number,
  winter: boolean,
  company: Company | null = null,
) {
  const cam = Math.floor(r.cam)
  sky(g, w, winter)
  hills(g, w, cam, winter)
  const first = Math.floor(cam / BLOCK_W)
  for (let i = first; i * BLOCK_W - cam < w; i++) {
    const b = blockAt(level, i)
    if (b.gap) continue
    const x = i * BLOCK_W - cam
    block(g, b, x, winter)
    const at = ((i % level.length) + level.length) % level.length
    if (at === 0 && i > 0) flag(g, x + 8, VIEW_H - b.h, t)
    if (b.crow && r.struck !== i) {
      const cx = crowX(i, r.x) - cam
      D.art(g, { rows: CROW.wings[Math.floor(t / 90 + i) % 2], colors: CROW.colors }, cx, VIEW_H - b.h - CROW_Y[b.crow] - 1)
    }
    if (b.acorn && !r.taken.has(i)) D.acorn(g, wickX(i) - cam, VIEW_H - b.h - ACORN_Y - Math.round(Math.sin(t / 220 + i)))
  }
  for (const f of company?.flags ?? []) pennant(g, f, level, cam, w, t)
  // Pets stand on the screen by the exact camera, not the rounded one, or they'd shake by a pixel.
  for (const v of company?.ghosts ?? []) ghost(g, v, r.cam, w)
  const moving = r.cam > 0
  if (r.stumble > 0) g.globalAlpha = 0.6
  runner(g, look, Math.round(r.x - r.cam), VIEW_H - r.y, r.ground, Math.floor(moving ? r.x / STRIDE : t / 110) % 2, r.ground)
  g.globalAlpha = 1
  for (const p of puffs) puff(g, p, cam, t, winter)
  const leg = BEAR.legs[Math.floor(moving ? r.cam / BEAR_STRIDE : t / 90) % 2]
  D.art(g, { rows: [...BEAR.body, ...leg], colors: BEAR.colors }, 11 + Math.round(bearAt(level, r) - BEAR_X), VIEW_H - bearY - 1)
}
