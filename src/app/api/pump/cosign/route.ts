/**
 * /api/pump/cosign — the second signature of a launch.
 *
 *   POST { subdomain, txBase64 } → { txBase64 }   signed by the wallet and the mint
 *   errors: 'bad-request' | 'launch-expired' | 'bad-transaction'
 *     | 'wallet-changed-tx' | 'wallet-not-signed' | 'too-many-tries' | 'redis-error'
 *
 * prepare-create hands out the transaction unsigned; the wallet signs it
 * first and may add safety checks. Here the mint signs that exact version,
 * once: the key is taken out of Redis in the same step, so it never signs two
 * transactions. A repeated request (lost answer) gets the same result back.
 * The owner's signature on the transaction is what proves who is asking.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isRedisConfigured, launchStore, validateSubdomain } from '@/lib/redis'
import { clientIp, hitRateLimit, visitorKey } from '@/lib/rate-limit'
import { addMintSignature, checkSigned, decodeTx } from '@/lib/pump/cosign'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })
/** A transaction is at most 1232 bytes, 1644 characters in base64. */
const MAX_BASE64 = 1700

const sameMessage = (a: string, b: string) => {
  const [x, y] = [decodeTx(a), decodeTx(b)]
  return Boolean(x && y) && Buffer.from(x!.message.serialize()).equals(Buffer.from(y!.message.serialize()))
}

export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) return err('redis-not-configured', 503)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const slug = typeof body?.subdomain === 'string' ? body.subdomain.trim().toLowerCase() : ''
  const signed = body?.txBase64
  if (validateSubdomain(slug) || typeof signed !== 'string' || !signed || signed.length > MAX_BASE64) return err('bad-request')
  try {
    const hits = await hitRateLimit(getRedis(), `pump-cosign:${visitorKey(clientIp(req))}`, 60, 60 * 60 * 1000)
    if (!hits.ok) return NextResponse.json({ error: 'too-many-tries', retryInMs: hits.retryInMs }, { status: 429 })

    const key = await launchStore.peekKey(slug)
    if (key) {
      const checked = checkSigned(key, signed)
      if ('error' in checked) return err(checked.error, 422)
      const taken = await launchStore.takeKey(slug)
      if (taken?.mint === key.mint) {
        const txBase64 = addMintSignature(key, checked.tx)
        await launchStore.saveCosigned(slug, txBase64).catch((e) => console.warn('[pump] cosigned not kept', e instanceof Error ? e.message : e))
        return NextResponse.json({ txBase64 })
      }
    }
    // Already signed: the same transaction gets the same answer, any other none.
    const before = await launchStore.cosigned(slug)
    if (before && sameMessage(before, signed)) return NextResponse.json({ txBase64: before })
    return err('launch-expired', 410)
  } catch (e) {
    console.error('[pump] cosign failed', e instanceof Error ? e.message : e)
    return err('redis-error', 502)
  }
}
