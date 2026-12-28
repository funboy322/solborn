/**
 * Who has the OG hats. Server only, kept for good.
 *
 *   og:wallets  hash wallet → number. Its size is how many are taken.
 *   og:pets     hash pet's public id → wallet
 *   og:pet      hash wallet → the pet wearing it now
 *   og:nets     set of hashed network addresses that claimed one
 */

import { getRedis } from '@/lib/redis'
import { OG_SLOTS } from './og-hat'

const keys = (prefix: string) => ['wallets', 'pets', 'pet', 'nets'].map((k) => `${prefix}:${k}`)

/** Checks and hands out a number in one step, so two claims can't share the last hat. */
const CLAIM_SCRIPT = `
local mine = redis.call("HGET", KEYS[1], ARGV[1])
local other = redis.call("HGET", KEYS[2], ARGV[2])
if other and other ~= ARGV[1] then return {"pet-has-one"} end
if mine then
  local old = redis.call("HGET", KEYS[3], ARGV[1])
  if old and old ~= ARGV[2] then redis.call("HDEL", KEYS[2], old) end
  redis.call("HSET", KEYS[2], ARGV[2], ARGV[1])
  redis.call("HSET", KEYS[3], ARGV[1], ARGV[2])
  return {"ok", mine, old or ""}
end
local taken = redis.call("HLEN", KEYS[1])
if taken >= tonumber(ARGV[4]) then return {"all-gone"} end
if ARGV[5] ~= "1" then return {"not-helped"} end
if redis.call("SISMEMBER", KEYS[4], ARGV[3]) == 1 then return {"network-has-one"} end
redis.call("HSET", KEYS[1], ARGV[1], taken + 1)
redis.call("HSET", KEYS[2], ARGV[2], ARGV[1])
redis.call("HSET", KEYS[3], ARGV[1], ARGV[2])
redis.call("SADD", KEYS[4], ARGV[3])
return {"ok", taken + 1, ""}`

export type OgClaim =
  | { ok: true; number: number; oldPet: string | null }
  | { ok: false; error: 'pet-has-one' | 'all-gone' | 'not-helped' | 'network-has-one' }

async function hashed(visitor: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`solborn-og:${visitor}`))
  return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function claimOg(wallet: string, pet: string, visitor: string, helped: boolean, prefix = 'og'): Promise<OgClaim> {
  const args = [wallet, `p:${pet}`, await hashed(visitor), String(OG_SLOTS), helped ? '1' : '0']
  const r = (await getRedis().eval(CLAIM_SCRIPT, keys(prefix), args)) as [string, (string | number)?, string?]
  if (r[0] !== 'ok') return { ok: false, error: r[0] as Exclude<OgClaim, { ok: true }>['error'] }
  const old = typeof r[2] === 'string' && r[2].startsWith('p:') ? r[2].slice(2) : null
  return { ok: true, number: Number(r[1]), oldPet: old && old !== pet ? old : null }
}

export async function ogTaken(): Promise<number> {
  return Number(await getRedis().hlen(keys('og')[0])) || 0
}

/** The number this wallet holds, or null. */
export async function ogNumberOf(wallet: string): Promise<number | null> {
  return Number(await getRedis().hget(keys('og')[0], wallet)) || null
}
