/**
 * Where things are in the village. Pure, shared by the server snapshot and
 * the canvas game.
 *
 * Coins sit in a district by how much of their curve has sold, so they move
 * on their own. A district shows PER_STREET houses per street. Scenes are
 * drawn at a small pixel size (SCENE_H tall) and scaled up on screen.
 */

import type { PetStage } from '@/lib/pet/sprite'

export type DistrictId = 'eggs' | 'hatchlings' | 'growing' | 'almost' | 'graduates'

export interface District {
  id: DistrictId
  name: string
  /** What puts a coin here, in a few words. */
  rule: string
}

export const DISTRICTS: readonly District[] = [
  { id: 'eggs', name: 'Eggs', rule: 'Not launched yet' },
  { id: 'hatchlings', name: 'Hatchlings', rule: 'Under 25% of the curve sold' },
  { id: 'growing', name: 'Growing', rule: '25 to 75% sold' },
  { id: 'almost', name: 'Almost', rule: '75% sold and up' },
  { id: 'graduates', name: 'Graduates', rule: 'On PumpSwap' },
]

export function districtOf(stage: PetStage): DistrictId {
  if (stage === 0) return 'eggs'
  if (stage === 1) return 'hatchlings'
  if (stage === 4) return 'almost'
  if (stage === 5) return 'graduates'
  return 'growing'
}

export function districtById(id: string): District | null {
  return DISTRICTS.find((d) => d.id === id) ?? null
}

export type HouseTier = 'nest' | 'tent' | 'cabin' | 'house' | 'big' | 'manor'
const TIERS: readonly HouseTier[] = ['nest', 'tent', 'cabin', 'house', 'big', 'manor']

/** The house grows with the pet: one size per stage. */
export function houseTier(stage: PetStage): HouseTier {
  return TIERS[stage]
}

export const PER_STREET = 8

/** Split a district's coins into streets. Always at least one street, maybe empty. */
export function streetsOf<T>(items: readonly T[]): T[][] {
  if (items.length === 0) return [[]]
  const out: T[][] = []
  for (let i = 0; i < items.length; i += PER_STREET) out.push(items.slice(i, i + PER_STREET))
  return out
}

// Scene geometry, in scene pixels.
export const SCENE_H = 208
export const VIEW_W = 320
export const PLOT_W = 80
export const MARGIN = 28
/** Empty plots shown on a street with room, so a quiet district still reads as a place. */
export const MIN_PLOTS = 3
/** Where house fronts stand. */
export const HOUSE_BASE = 124
/** The road the pets stand on. */
export const ROAD_TOP = 128
export const ROAD_BOTTOM = 154
/** The player may walk anywhere between these lines. */
export const WALK_TOP = 140
export const WALK_BOTTOM = 202

/** Plots on a street: its houses, plus empty ones up to MIN_PLOTS. */
export function plotCount(houses: number): number {
  return Math.max(houses, MIN_PLOTS)
}

export function sceneWidth(plots: number): number {
  return Math.max(VIEW_W, MARGIN * 2 + PLOT_W * plots)
}

/** The centre x of plot i. */
export function plotCenter(i: number): number {
  return MARGIN + PLOT_W * i + PLOT_W / 2
}

export interface Point {
  x: number
  y: number
}

export function clampWalk(p: Point, width: number): Point {
  return {
    x: Math.min(width - 10, Math.max(10, p.x)),
    y: Math.min(WALK_BOTTOM, Math.max(WALK_TOP, p.y)),
  }
}

/** The plot the player stands in front of, or null when not close to any house. */
export function nearPlot(p: Point, plots: number): number | null {
  if (p.y > ROAD_BOTTOM + 16) return null
  const i = Math.floor((p.x - MARGIN) / PLOT_W)
  if (i < 0 || i >= plots) return null
  return Math.abs(p.x - plotCenter(i)) <= PLOT_W / 2 - 8 ? i : null
}

/** Walk speed, scene pixels per second. */
export const WALK_SPEED = 70

/** One step of keyboard walking: dx and dy are -1, 0 or 1. */
export function stepBy(p: Point, dx: number, dy: number, dtMs: number, width: number): Point {
  if (dx === 0 && dy === 0) return p
  const len = Math.hypot(dx, dy)
  const d = (WALK_SPEED * dtMs) / 1000
  return clampWalk({ x: p.x + (dx / len) * d, y: p.y + (dy / len) * d }, width)
}

/** One step toward a tapped point. Arrives exactly, never overshoots. */
export function stepToward(p: Point, target: Point, dtMs: number, width: number): Point {
  const t = clampWalk(target, width)
  const dist = Math.hypot(t.x - p.x, t.y - p.y)
  const d = (WALK_SPEED * dtMs) / 1000
  if (dist <= d) return t
  return clampWalk({ x: p.x + ((t.x - p.x) / dist) * d, y: p.y + ((t.y - p.y) / dist) * d }, width)
}

/** Where the camera's left edge sits to keep the player in view. */
export function cameraX(playerX: number, width: number, viewW = VIEW_W): number {
  return Math.round(Math.min(Math.max(0, playerX - viewW / 2), Math.max(0, width - viewW)))
}
