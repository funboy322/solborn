/**
 * The big bear, as pixels. Our own art, drawn from ellipses lit from the top
 * left, in the colours of the bear that chases you on /run. Pure, so the
 * clearing, the village map and the share card draw the same animal.
 *
 * Coordinates: x from its middle, y up from the ground it stands on (0 is the
 * lowest row).
 */

export type BearPose = 'stand' | 'roar' | 'hurt' | 'asleep'

export interface BearDot {
  x: number
  y: number
  c: string
}

const FUR = ['#c4553f', '#9b3a2e', '#74271e'] as const
const PALE = ['#eba585', '#d98a6a', '#b96f52'] as const
const DARK = '#5c1f18'
const INK = '#1b100c'
const WHITE = '#ffffff'
const BLUSH = '#e2453a'

type Shades = readonly [string, string, string]

class Fur {
  private dots = new Map<string, BearDot>()

  set(x: number, y: number, c: string) {
    this.dots.set(`${x},${y}`, { x, y, c })
  }

  /** A lit ball: bright at the top left, dark at the bottom right. */
  ball(cx: number, cy: number, rx: number, ry: number, [light, mid, dark]: Shades) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x - cx) / (rx + 0.5)
        const v = (y - cy) / (ry + 0.5)
        if (u * u + v * v > 1) continue
        const lit = v * 0.8 - u * 0.6
        this.set(x, y, lit > 0.52 ? light : lit < -0.5 ? dark : mid)
      }
  }

  /** A thick limb from one point to another. */
  limb(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number) {
    const n = 8
    for (let k = 0; k <= n; k++) {
      const s = k / n
      this.ball(x0 + (x1 - x0) * s, y0 + (y1 - y0) * s, r0 + (r1 - r0) * s, r0 + (r1 - r0) * s, [FUR[1], FUR[1], k === n ? FUR[1] : FUR[2]])
    }
  }

  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c)
  }

  /** One part of the body, laid over the rest with a single dark line around it. */
  part(draw: (f: Fur) => void) {
    const f = new Fur()
    draw(f)
    for (const { x, y } of f.list())
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!f.dots.has(`${x + dx},${y + dy}`)) f.set(x + dx, y + dy, INK)
    for (const d of f.list()) this.set(d.x, d.y, d.c)
  }

  list(): BearDot[] {
    return [...this.dots.values()]
  }
}

function claws(f: Fur, x: number, y: number, up: boolean) {
  for (const dx of [-3, 0, 3]) f.rect(x + dx, up ? y : y - 1, 1, 2, WHITE)
}

function head(f: Fur, cx: number, cy: number, pose: BearPose, frame: 0 | 1) {
  for (const s of [-1, 1]) {
    f.ball(cx + s * 12, cy + 11, 5, 5, FUR)
    f.ball(cx + s * 12, cy + 11, 2.4, 2.4, PALE)
  }
  f.ball(cx, cy, 17, 13, FUR)
  f.ball(cx, cy - 5, 8.5, 6, PALE)
  f.rect(cx - 3, cy - 2, 7, 3, INK)
  f.rect(cx - 2, cy, 2, 1, '#6b5a50')

  if (pose === 'asleep' || pose === 'hurt') {
    for (const s of [-1, 1]) {
      const x = cx + s * 8
      if (pose === 'asleep') {
        f.rect(x - 2, cy + 3, 5, 1, INK)
        f.set(x - 3, cy + 4, INK)
        f.set(x + 3, cy + 4, INK)
      } else {
        // > <
        for (const [dx, dy] of [[2, 2], [1, 1], [0, 0], [1, -1], [2, -2]]) f.rect(x + s * (dx - 1), cy + 4 + dy, 1, 1, INK)
      }
    }
    f.rect(cx - 2, cy - 8, 5, 1, INK)
    if (pose === 'hurt') f.rect(cx - 1, cy - 9, 3, 1, INK)
    return
  }
  for (const s of [-1, 1]) {
    const x = cx + s * 8
    f.rect(x - 2, cy + 1, 4, 4, WHITE)
    f.rect(x - (s > 0 ? 2 : 0), cy + 1, 2, 3, INK)
    // Brows that slope to the nose.
    for (let k = 0; k < 6; k++) f.rect(x + s * (k - 2) - (s < 0 ? 1 : 0), cy + 5 + Math.floor(k / 2), 1, 2, DARK)
  }
  if (pose === 'roar') {
    const open = 5 + frame
    f.rect(cx - 5, cy - 6 - open, 11, open + 2, INK)
    f.rect(cx - 3, cy - 6 - open, 7, 2, BLUSH)
    for (const dx of [-5, 4]) f.rect(cx + dx, cy - 7, 2, 3, WHITE)
  } else {
    f.rect(cx, cy - 6, 1, 3, INK)
    f.rect(cx - 4, cy - 8, 9, 2, INK)
    for (const dx of [-3, 2]) f.rect(cx + dx, cy - 8, 2, 1, WHITE)
  }
}

const made = new Map<string, readonly BearDot[]>()

export function bearDots(pose: BearPose, frame: 0 | 1 = 0): readonly BearDot[] {
  const key = `${pose}:${frame}`
  const kept = made.get(key)
  if (kept) return kept
  const f = new Fur()
  if (pose === 'asleep') {
    // On its belly, breathing.
    f.part((b) => {
      b.ball(35, 9, 4, 4, FUR)
      b.ball(10, 12 + frame * 0.6, 27, 11 + frame * 0.8, FUR)
    })
    f.part((b) => b.ball(27, 4, 8, 3.4, FUR))
    f.part((b) => head(b, -19, 14, pose, frame))
    f.part((b) => {
      b.ball(-3, 4, 9, 3.4, FUR)
      claws(b, -8, 3, false)
    })
  } else {
    const bob = pose === 'stand' ? frame : 0
    f.part((b) => {
      b.ball(0, 21 - bob * 0.5, 22, 19.2, FUR)
      b.ball(0, 18 - bob * 0.5, 14, 14, PALE)
    })
    for (const s of [-1, 1])
      f.part((b) => {
        b.ball(s * 13, 5, 9, 4.3, FUR)
        b.ball(s * 13, 4, 5, 2.3, PALE)
      })
    for (const s of [-1, 1])
      f.part((b) => {
        if (pose === 'roar') {
          b.limb(s * 18, 32, s * (29 + frame), 48 + frame, 7, 6)
          claws(b, s * (29 + frame), 53 + frame, true)
        } else if (pose === 'hurt') b.limb(s * 19, 31, s * 11, 22, 7, 6)
        else {
          b.limb(s * 19, 31 - bob, s * 25, 15 - bob, 7, 6)
          claws(b, s * 25, 11 - bob, false)
        }
      })
    f.part((b) => head(b, 0, 48 - bob, pose, frame))
  }
  const dots = f.list()
  made.set(key, dots)
  return dots
}
