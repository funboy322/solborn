/**
 * Chart run: how the pet moves. Pure and stepped at a fixed rate, so the game
 * and the test bot follow the same rules.
 *
 * The camera moves on by itself and the pet runs with it. Running into a
 * block or a pole holds the pet back while the bear, at the left edge, keeps
 * coming. Falling into a gap or being caught ends the run. One button: tap to
 * hop, hold to jump higher, tap again in the air for a second, smaller jump.
 */

import { BLOCK_W, WICK_H, type Block } from './level'

export const STEP = 1 / 120
/** Where the pet runs on screen when nothing holds it back. */
export const HOME_X = 84
/** Screen x where the bear catches it. */
export const BEAR_X = 26
const HALF = 6
const START_SPEED = 92
const TOP_SPEED = 160
const SPEED_PER_BLOCK = 0.42
const GRAVITY = 760
const JUMP = 226
const SECOND_JUMP = 190
/** Weaker gravity while the button is held on the way up. */
const HOLD_GRAVITY = 470
const COYOTE = 0.09
const BUFFER = 0.12
/** A block this much higher is walked over without a jump. */
const CURB = 4

export interface Run {
  /** World x of the pet's middle and the camera's left edge. */
  x: number
  cam: number
  /** Feet above the bottom of the scene. */
  y: number
  vy: number
  ground: boolean
  /** Seconds since it last stood, and since the last press. */
  air: number
  pressed: number
  second: boolean
  acorns: number
  /** Blocks whose acorn is taken, by position since the start. */
  taken: Set<number>
  over: null | 'gap' | 'bear'
}

export interface Input {
  /** Went down since the last step. */
  press: boolean
  held: boolean
}

export function startRun(level: readonly Block[]): Run {
  return { x: HOME_X, cam: 0, y: level[0].h, vy: 0, ground: true, air: 0, pressed: 1, second: true, acorns: 0, taken: new Set(), over: null }
}

export const blockAt = (level: readonly Block[], i: number): Block => level[((i % level.length) + level.length) % level.length]

/** World x of the pole on block i. */
export const wickX = (i: number) => i * BLOCK_W + BLOCK_W / 2
const WICK_HALF = 2

/** Highest thing to stand on between two world x's; -Infinity over a gap. */
function topBetween(level: readonly Block[], from: number, to: number): number {
  let top = -Infinity
  for (let i = Math.floor(from / BLOCK_W); i <= Math.floor(to / BLOCK_W); i++) {
    const b = blockAt(level, i)
    if (b.gap) continue
    const pole = b.wick && to >= wickX(i) - WICK_HALF && from <= wickX(i) + WICK_HALF
    top = Math.max(top, b.h + (pole ? WICK_H : 0))
  }
  return top
}

/** Candles behind the pet, across laps. */
export function candlesPassed(level: readonly Block[], x: number): number {
  const i = Math.floor(x / BLOCK_W)
  const lead = level.filter((b) => b.lead).length
  const lap = Math.floor(i / level.length)
  return lap * (level.length - lead) + Math.max(0, (i % level.length) - lead + (i % level.length >= lead ? 1 : 0))
}

export const speedAt = (x: number) => Math.min(TOP_SPEED, START_SPEED + (Math.max(0, x) / BLOCK_W) * SPEED_PER_BLOCK)

/** Moves the run on by STEP, in place. Returns what happened, for sounds and dust. */
export function step(level: readonly Block[], r: Run, input: Input): 'jump' | 'land' | 'acorn' | 'over' | null {
  if (r.over) return null
  let event: 'jump' | 'land' | 'acorn' | null = null
  const speed = speedAt(r.cam + HOME_X)
  r.cam += speed * STEP

  r.pressed = input.press ? 0 : r.pressed + STEP
  if (r.pressed <= BUFFER) {
    if (r.ground || r.air <= COYOTE) {
      r.vy = JUMP
      r.ground = false
      r.air = COYOTE + 1
      r.pressed = 1
      event = 'jump'
    } else if (r.second && input.press) {
      r.vy = SECOND_JUMP
      r.second = false
      r.pressed = 1
      event = 'jump'
    }
  }

  // Forward, unless something taller is in the way. Behind its place it runs a little faster.
  const nx = r.x + speed * (r.x - r.cam < HOME_X - 0.5 ? 1.14 : 1) * STEP
  if (topBetween(level, r.x + HALF, nx + HALF) <= r.y + CURB) r.x = Math.min(nx, r.cam + HOME_X)

  const floor = topBetween(level, r.x - HALF + 1, r.x + HALF)
  if (r.ground) {
    if (floor >= r.y - CURB && floor > -Infinity) r.y = floor
    else {
      r.ground = false
      r.air = 0
      r.vy = 0
    }
  }
  if (!r.ground) {
    r.air += STEP
    r.vy -= (input.held && r.vy > 0 ? HOLD_GRAVITY : GRAVITY) * STEP
    r.y += r.vy * STEP
    if (r.vy <= 0 && r.y <= floor) {
      r.y = floor
      r.vy = 0
      r.ground = true
      r.air = 0
      r.second = true
      event = 'land'
    }
  }

  const i = Math.floor(r.x / BLOCK_W)
  const b = blockAt(level, i)
  if (b.acorn && !r.taken.has(i) && Math.abs(r.x - wickX(i)) < 11 && r.y < b.h + ACORN_Y + 12 && r.y + 16 > b.h + ACORN_Y) {
    r.taken.add(i)
    r.acorns++
    event = 'acorn'
  }

  if (r.y < -30) r.over = 'gap'
  else if (r.x - r.cam < BEAR_X) r.over = 'bear'
  return r.over ? 'over' : event
}

/** How high above its block an acorn floats. */
export const ACORN_Y = 26
