/** The wallet map as a plain SVG for the share card: circles and lines only, since card images can't load fonts. */

import { LOCK_ID, devTies, inGroup, layoutMap, mapTies, type CoinMap } from '@/lib/check-map'
import { GRID, petPixels, type PetMood, type PetStage } from '@/lib/pet/sprite'

const INK = '#0a0a0a'
const ACCENT = '#6b2fd9'
const PET = { k: INK, b: ACCENT, w: '#ffffff' }

export function mapSvg(map: CoinMap, devLockPct: number, pet: { stage: PetStage; mood: PetMood; variant: number }, width: number, height: number): string {
  const spots = layoutMap(map, devLockPct, width, height)
  const at = new Map(spots.map((s) => [s.id, s]))
  const ties = devTies(map)
  const lines = mapTies(map, devLockPct).map((t) => {
    const [a, b] = [at.get(t.a), at.get(t.b)]
    if (!a || !b) return ''
    const ours = t.a === map.dev || t.b === map.dev || (ties.has(t.a) && ties.has(t.b))
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${ours ? ACCENT : INK}" stroke-width="4"/>`
  })
  const marks = spots.map((s) => {
    const circle = (fill: string, stroke: string, more = '') => `<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${fill}" stroke="${stroke}" stroke-width="3"${more}/>`
    if (s.id === LOCK_ID) return circle('#ffffff', ACCENT, ' stroke-dasharray="10 8"')
    if (s.kind === 'source') return `<rect x="${s.x - s.r}" y="${s.y - s.r}" width="${s.r * 2}" height="${s.r * 2}" fill="${INK}"/>`
    if (s.kind === 'dev') {
      const cell = (s.r * 1.25) / GRID
      const dots = petPixels({ ...pet, frame: 0 }).map((p) => `<rect x="${p.x}" y="${p.y}" width="1.02" height="1.02" fill="${PET[p.ink]}"/>`)
      return `${circle('#ffffff', ACCENT)}<g transform="translate(${s.x - (cell * GRID) / 2} ${s.y - (cell * GRID) / 2}) scale(${cell})">${dots.join('')}</g>`
    }
    if (ties.has(s.id)) return circle(ACCENT, ACCENT)
    return inGroup(map, s.id) ? circle(INK, INK) : circle('#f2f2f2', INK)
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${lines.join('')}${marks.join('')}</svg>`
}
