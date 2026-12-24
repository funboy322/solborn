/**
 * The creator's sign-in on /pet: a random token in an httpOnly cookie, mapped
 * to the wallet in Redis. Shared by /api/tama/coins and the village house editor.
 */

import type { NextRequest } from 'next/server'
import { getRedis } from '@/lib/redis'

export const WALLET_COOKIE = 'sb_pet_wallet'
export const WALLET_SESSION_TTL = 30 * 24 * 60 * 60
export const walletSessionKey = (token: string) => `petwallet:${token}`

export async function sessionWallet(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(WALLET_COOKIE)?.value
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null
  return (await getRedis().get<string>(walletSessionKey(token))) ?? null
}
