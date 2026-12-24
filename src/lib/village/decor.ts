/**
 * How a creator dressed up their coin's house in the village. Pure: shared by
 * the API, the street and the editor on /pet. Choices only, no free text, so
 * nothing on a street needs moderating.
 */

export const ROOF_IDS = ['auto', 'red', 'green', 'orange', 'purple', 'teal', 'pink', 'brown', 'navy'] as const
export const FENCE_IDS = ['none', 'wood', 'white', 'hedge'] as const
export const GARDEN_IDS = ['none', 'flowers', 'pumpkins', 'sunflowers', 'mushrooms'] as const
export const EXTRA_IDS = ['none', 'mailbox', 'lamp', 'bench', 'well'] as const

export type RoofId = (typeof ROOF_IDS)[number]
export type FenceId = (typeof FENCE_IDS)[number]
export type GardenId = (typeof GARDEN_IDS)[number]
export type ExtraId = (typeof EXTRA_IDS)[number]

export interface HouseDecor {
  roof: RoofId
  fence: FenceId
  garden: GardenId
  extra: ExtraId
}

export const PLAIN_DECOR: HouseDecor = { roof: 'auto', fence: 'none', garden: 'none', extra: 'none' }

/** Roof paint: [main, stripe]. 'auto' keeps the coin's own colour (blue for beta, black for SBORN). */
export const ROOF_PAINT: Record<Exclude<RoofId, 'auto'>, [string, string]> = {
  red: ['#c2453a', '#8a2b25'],
  green: ['#4f8a5b', '#33613d'],
  orange: ['#d08a2e', '#97601b'],
  purple: ['#8a5bb0', '#5f3c80'],
  teal: ['#3a8fa0', '#256673'],
  pink: ['#d9719a', '#a44a6f'],
  brown: ['#8a5a3a', '#5e3b24'],
  navy: ['#3b4a7a', '#262f52'],
}

export const LABELS = {
  roof: { auto: 'Its own', red: 'Red', green: 'Green', orange: 'Orange', purple: 'Purple', teal: 'Teal', pink: 'Pink', brown: 'Brown', navy: 'Navy' },
  fence: { none: 'No fence', wood: 'Wood', white: 'White picket', hedge: 'Hedge' },
  garden: { none: 'Grass', flowers: 'Flowers', pumpkins: 'Pumpkins', sunflowers: 'Sunflowers', mushrooms: 'Mushrooms' },
  extra: { none: 'Nothing', mailbox: 'Mailbox', lamp: 'Lamp', bench: 'Bench', well: 'Well' },
} as const

function pick<T extends string>(ids: readonly T[], v: unknown, fallback: T): T {
  return typeof v === 'string' && (ids as readonly string[]).includes(v) ? (v as T) : fallback
}

/** Anything from the wire or Redis becomes a valid decor; unknown parts fall back to plain. */
export function cleanDecor(raw: unknown): HouseDecor {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    roof: pick(ROOF_IDS, r.roof, 'auto'),
    fence: pick(FENCE_IDS, r.fence, 'none'),
    garden: pick(GARDEN_IDS, r.garden, 'none'),
    extra: pick(EXTRA_IDS, r.extra, 'none'),
  }
}

/** True when the request names only known parts, so a typo is an error rather than a silent reset. */
export function isDecor(raw: unknown): raw is HouseDecor {
  if (!raw || typeof raw !== 'object') return false
  const r = raw as Record<string, unknown>
  return (
    ROOF_IDS.includes(r.roof as RoofId) &&
    FENCE_IDS.includes(r.fence as FenceId) &&
    GARDEN_IDS.includes(r.garden as GardenId) &&
    EXTRA_IDS.includes(r.extra as ExtraId)
  )
}

export const isPlain = (d: HouseDecor) =>
  d.roof === 'auto' && d.fence === 'none' && d.garden === 'none' && d.extra === 'none'

export const decorKey = (slug: string) => `village:house:${slug}`
