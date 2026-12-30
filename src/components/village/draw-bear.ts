/** Puts the big bear on a canvas. Each picture of it is made once and kept. */

import { bearDots, type BearPose } from '@/lib/village/bear-art'
import type { Ctx } from './draw'

const HALF = 46
const TALL = 70
const made = new Map<string, HTMLCanvasElement>()

function picture(pose: BearPose, frame: 0 | 1): HTMLCanvasElement {
  const key = `${pose}:${frame}`
  const kept = made.get(key)
  if (kept) return kept
  const c = document.createElement('canvas')
  c.width = HALF * 2
  c.height = TALL
  const g = c.getContext('2d')!
  for (const d of bearDots(pose, frame)) {
    g.fillStyle = d.c
    g.fillRect(d.x + HALF, TALL - 1 - d.y, 1, 1)
  }
  made.set(key, c)
  return c
}

/** The bear with its feet at (x, y), x its middle. */
export function bear(g: Ctx, pose: BearPose, x: number, y: number, frame: 0 | 1) {
  g.fillStyle = 'rgba(0,0,0,.2)'
  g.beginPath()
  g.ellipse(x, y, pose === 'asleep' ? 38 : 28, 4, 0, 0, Math.PI * 2)
  g.fill()
  g.drawImage(picture(pose, frame), Math.round(x) - HALF, Math.round(y) - TALL + 1)
}
