/**
 * Fixed-window rate limit over any store with incr and expire, such as the
 * Upstash Redis client. Shared across serverless instances, unlike the old
 * in-memory Maps in the generation routes.
 */

export interface CounterStore {
  incr(key: string): Promise<number>
  expire(key: string, seconds: number): Promise<unknown>
}

export interface RateLimitResult {
  ok: boolean
  /** 0 when allowed; otherwise ms until the window resets. */
  retryInMs: number
}

export async function hitRateLimit(
  store: CounterStore,
  id: string,
  limit: number,
  windowMs: number,
  now: number = Date.now(),
): Promise<RateLimitResult> {
  const windowStart = Math.floor(now / windowMs) * windowMs
  const key = `ratelimit:${id}:${windowStart}`
  const count = await store.incr(key)
  await store.expire(key, Math.ceil(windowMs / 1000))
  if (count <= limit) return { ok: true, retryInMs: 0 }
  return { ok: false, retryInMs: windowStart + windowMs - now }
}

/**
 * Cloudflare sets cf-connecting-ip to the visitor's address; other hosts use x-forwarded-for.
 * Off Cloudflare a client can set either header itself, so the limit is only firm there.
 */
export function clientIp(req: Request): string {
  const cloudflare = req.headers.get('cf-connecting-ip')?.trim()
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return cloudflare || forwarded || req.headers.get('x-real-ip') || 'unknown'
}
