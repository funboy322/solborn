/**
 * A player's village progress in Redis: village:p:<publicId>, one JSON
 * value, kept 400 days. Server only.
 */

import { getRedis } from '@/lib/redis'
import { freshPlayer, onDay, type VillagePlayer } from './requests'

const TTL = 400 * 24 * 60 * 60
const key = (id: string) => `village:p:${id}`

function clean(raw: unknown, day: number): VillagePlayer {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<VillagePlayer>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').slice(0, 200) : [])
  const ran = Object.fromEntries(
    Object.entries(r.ran && typeof r.ran === 'object' ? r.ran : {})
      .filter(([, v]) => n(v) > 0)
      .slice(0, 200)
      .map(([k, v]) => [k, n(v)]),
  )
  return onDay(
    {
      acorns: n(r.acorns),
      earned: n(r.earned),
      done: strings(r.done),
      carry: typeof r.carry === 'string' ? r.carry : null,
      day: typeof r.day === 'number' ? r.day : day,
      hats: strings(r.hats),
      hat: typeof r.hat === 'string' ? r.hat : null,
      ...(n(r.og) > 0 ? { og: n(r.og) } : {}),
      ...(Object.keys(ran).length > 0 ? { ran } : {}),
    },
    day,
  )
}

export async function loadVillagePlayer(id: string, day: number): Promise<VillagePlayer> {
  const raw = await getRedis().get(key(id))
  return raw ? clean(raw, day) : freshPlayer(day)
}

export async function saveVillagePlayer(id: string, p: VillagePlayer): Promise<void> {
  await getRedis().set(key(id), p, { ex: TTL })
}
