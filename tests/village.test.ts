import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DISTRICTS,
  PER_STREET,
  VIEW_W,
  WALK_BOTTOM,
  WALK_TOP,
  cameraX,
  clampWalk,
  districtOf,
  houseTier,
  nearPlot,
  plotCenter,
  plotCount,
  sceneWidth,
  stepBy,
  stepToward,
  streetsOf,
} from '../src/lib/village/layout'

test('districts follow the curve stage', () => {
  assert.deepEqual(
    ([0, 1, 2, 3, 4, 5] as const).map(districtOf),
    ['eggs', 'hatchlings', 'growing', 'growing', 'almost', 'graduates'],
  )
  assert.equal(DISTRICTS.length, 5)
})

test('house size grows with the stage', () => {
  assert.deepEqual(([0, 1, 2, 3, 4, 5] as const).map(houseTier), ['nest', 'tent', 'cabin', 'house', 'big', 'manor'])
})

test('streets hold PER_STREET houses, and an empty district still has one street', () => {
  assert.deepEqual(streetsOf([]), [[]])
  const many = Array.from({ length: PER_STREET * 2 + 1 }, (_, i) => i)
  const streets = streetsOf(many)
  assert.equal(streets.length, 3)
  assert.equal(streets[0].length, PER_STREET)
  assert.equal(streets[2].length, 1)
})

test('a quiet street shows empty plots, and the scene is never narrower than the view', () => {
  assert.equal(plotCount(0), 3)
  assert.equal(plotCount(5), 5)
  assert.equal(sceneWidth(1), VIEW_W)
  assert.ok(sceneWidth(8) > VIEW_W)
})

test('walking stays inside the walk area', () => {
  const w = sceneWidth(3)
  assert.deepEqual(clampWalk({ x: -50, y: 0 }, w), { x: 10, y: WALK_TOP })
  assert.deepEqual(clampWalk({ x: 9999, y: 999 }, w), { x: w - 10, y: WALK_BOTTOM })
  const p = stepBy({ x: 100, y: 170 }, 1, 0, 1000, w)
  assert.equal(p.y, 170)
  assert.ok(p.x > 160 && p.x < 180)
})

test('walking to a tapped point arrives without overshooting', () => {
  const w = sceneWidth(8)
  let p = { x: 50, y: 180 }
  const target = { x: 300, y: 150 }
  for (let i = 0; i < 200; i++) p = stepToward(p, target, 50, w)
  assert.deepEqual(p, target)
})

test('the player is near a house only in front of it', () => {
  const x = plotCenter(2)
  assert.equal(nearPlot({ x, y: 150 }, 4), 2)
  assert.equal(nearPlot({ x, y: 200 }, 4), null)
  assert.equal(nearPlot({ x: x + 40, y: 150 }, 4), null)
  assert.equal(nearPlot({ x: plotCenter(5), y: 150 }, 4), null)
})

test('the camera follows the player and stops at the edges', () => {
  const w = sceneWidth(8)
  assert.equal(cameraX(10, w), 0)
  assert.equal(cameraX(w, w), w - VIEW_W)
  assert.equal(cameraX(400, w), 400 - VIEW_W / 2)
})
