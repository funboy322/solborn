/**
 * Chart run: how the pet moves. Pure and stepped at a fixed rate, so the game
 * and the test bot follow the same rules.
 *
 * The camera moves on by itself and the pet runs with it. Running into a
 * block, a pole or a crow costs ground, and the bear at the left edge gets
 * nearer every lap; an acorn wins some of it back. Falling into a gap or being
 * caught ends the run. One button: tap to hop, hold to jump higher, tap again
 * in the air for a second, smaller jump.
 *
 * It gets faster by running the same rules at a higher pace: a jump covers the
 * same candles at any speed, there is only less time to decide.
 */

import { BLOCK_W, LEAD, WICK_H, candlesIn, lapOf, type Block } from './level'

export const STEP = 1 / 120
/** Where the pet runs on screen when nothing holds it back. */
export const HOME_X = 84
/** Screen x where the bear catches it on the first lap, how much nearer it gets each lap, and when it stops. */
export const BEAR_X = 26
const BEAR_LAP = 10
const BEAR_NEAR = 28
const HALF = 6
const SPEED = 125
/** The pace starts at 1 and climbs fast, by half of PACE_GAIN over PACE_HALF blocks; PACE_ON keeps it climbing, so no run lasts forever. */
const PACE_GAIN = 1.3
const PACE_HALF = 170
const PACE_ON = 0.0005
/** How much faster it runs when behind its place, and with an acorn. */
const CATCH_UP = 1.04
const BOOST = 1.35
/** Ground an acorn wins back, in scene pixels. */
const ACORN_GAIN = 18
/** A crow knocks the pet out of its stride: this long, at this share of its speed. */
const STUMBLE = 0.32
const STUMBLE_SPEED = 0.4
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
  /** Ground still to win back from acorns, time left in a stumble, and the last crow it ran into. */
  boost: number
  stumble: number
  struck: number
  hits: number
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
  return { x: HOME_X, cam: 0, y: level[0].h, vy: 0, ground: true, air: 0, pressed: 1, second: true, acorns: 0, boost: 0, stumble: 0, struck: -1, hits: 0, taken: new Set(), over: null }
}

export const blockAt = (level: readonly Block[], i: number): Block =>
  i < 0 ? level[((i % level.length) + level.length) % level.length] : lapOf(level, Math.floor(i / level.length))[i % level.length]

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
  const candles = candlesIn(level)
  const inLap = (i % level.length) - LEAD + 1
  return Math.floor(i / level.length) * candles + Math.min(candles, Math.max(0, inLap))
}

export function paceAt(x: number): number {
  const blocks = Math.max(0, x) / BLOCK_W
  return 1 + (PACE_GAIN * blocks) / (blocks + PACE_HALF) + PACE_ON * blocks
}

/** Screen x where the bear catches the pet now. */
export const bearAt = (level: readonly Block[], r: Run) => BEAR_X + Math.min(BEAR_NEAR, (BEAR_LAP * r.cam) / (level.length * BLOCK_W))

/** Feet of a crow above its block, and its height. */
export const CROW_Y = { low: 3, high: 29 } as const
const CROW_H = 7
/** A crow flies towards the pet, half as fast as the pet runs, and meets it over the middle of its block. */
export const crowX = (i: number, petX: number) => wickX(i) + (wickX(i) - petX) * 0.5

export type RunEvent = 'jump' | 'land' | 'acorn' | 'hit' | 'over'

/** Moves the run on by STEP, in place. Returns what happened, for sounds and dust. */
export function step(level: readonly Block[], r: Run, input: Input): RunEvent | null {
  if (r.over) return null
  let event: RunEvent | null = null
  const dt = STEP * paceAt(r.cam + HOME_X)
  r.cam += SPEED * dt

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

  // Forward, unless something taller is in the way. Behind its place it slowly catches up; an acorn helps.
  const behind = r.x - r.cam < HOME_X - 0.5
  const rate = r.stumble > 0 ? STUMBLE_SPEED : !behind ? 1 : r.boost > 0 ? BOOST : CATCH_UP
  if (r.stumble > 0) r.stumble -= dt
  else if (r.boost > 0) r.boost = behind ? r.boost - SPEED * (BOOST - 1) * dt : 0
  const nx = r.x + SPEED * rate * dt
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
    r.vy -= (input.held && r.vy > 0 ? HOLD_GRAVITY : GRAVITY) * dt
    r.y += r.vy * dt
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
    r.boost += ACORN_GAIN
    event = 'acorn'
  }
  if (b.crow && r.struck !== i && Math.abs(crowX(i, r.x) - r.x) < 9) {
    const crow = b.h + CROW_Y[b.crow]
    if (r.y + 1 < crow + CROW_H && r.y + 13 > crow) {
      r.struck = i
      r.hits++
      r.stumble = STUMBLE
      event = 'hit'
    }
  }

  if (r.y < -30) r.over = 'gap'
  else if (r.x - r.cam < bearAt(level, r)) r.over = 'bear'
  return r.over ? 'over' : event
}

/** How high above its block an acorn floats. */
export const ACORN_Y = 26
