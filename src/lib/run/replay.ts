/**
 * A run as its button presses. The rules are fixed steps of plain arithmetic,
 * so the same level and the same presses always end the same way: the server
 * plays a run again to know its score, and the game plays other people's runs
 * as ghosts.
 *
 * The log is a list of whole numbers, one for every step where the button
 * did something: steps since the last one * 4, + 1 for a press, + 2 while held.
 */

import type { Block } from './level'
import { STEP, candlesPassed, startRun, step, type Input, type Run } from './physics'

/** Goes up when the way a run plays out changes: presses made under other rules can't be played again. */
export const RULES = 2

/** Ten minutes. Nothing after that counts. */
export const MAX_STEPS = Math.round(600 / STEP)
export const MAX_LOG = 6000

export interface Recorder {
  log: number[]
  /** Call with the input of every step, before the step. */
  note(input: Input): void
}

export function recorder(): Recorder {
  const log: number[] = []
  let quiet = 0
  let held = false
  let steps = 0
  return {
    log,
    note(input) {
      if (steps++ >= MAX_STEPS || log.length >= MAX_LOG) return
      if (input.press || input.held !== held) {
        log.push(quiet * 4 + (input.press ? 1 : 0) + (input.held ? 2 : 0))
        quiet = 0
        held = input.held
      }
      quiet++
    },
  }
}

export function isLog(v: unknown): v is number[] {
  return Array.isArray(v) && v.length <= MAX_LOG && v.every((n) => Number.isSafeInteger(n) && n >= 0 && n < MAX_STEPS * 4)
}

export interface Playback {
  run: Run
  /** Plays one step. */
  next(): void
}

export function playback(level: readonly Block[], log: readonly number[]): Playback {
  const run = startRun(level)
  let at = 0
  let quiet = 0
  let held = false
  return {
    run,
    next() {
      let press = false
      if (at < log.length && quiet === log[at] >> 2) {
        press = Boolean(log[at] & 1)
        held = Boolean(log[at] & 2)
        at++
        quiet = 0
      }
      quiet++
      step(level, run, { press, held })
    },
  }
}

export interface RunScore {
  candles: number
  acorns: number
  how: 'gap' | 'bear'
  /** Where it ended, in scene pixels from the start. */
  x: number
}

export function scoreOf(level: readonly Block[], r: Run): RunScore {
  return { candles: candlesPassed(level, r.x), acorns: r.acorns, how: r.over ?? 'bear', x: Math.round(r.x) }
}

/** Plays a whole run, up to MAX_STEPS. */
export function replay(level: readonly Block[], log: readonly number[]): RunScore {
  const p = playback(level, log)
  for (let n = 0; n < MAX_STEPS && !p.run.over; n++) p.next()
  return scoreOf(level, p.run)
}
