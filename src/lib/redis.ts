/**
 * Upstash Redis client + subdomain mirror helpers.
 *
 * SolBorn is local-first (zustand persist in the browser), so we only touch
 * Redis when a creator opts in by claiming a custom subdomain. Once they
 * claim "harmonia", we push a "public mirror" of the product into Redis
 * so visitors hitting `harmonia.solborn.xyz` can server-render the page
 * even though they don't have the agent in their own zustand store.
 *
 * Two keys per subdomain:
 *   subdomain:owner:<slug>    → wallet address that claimed the slug
 *                                (SETNX so concurrent claims serialise cleanly)
 *   subdomain:mirror:<slug>   → JSON ProductMirror, refreshed on Republish
 *   wallet:<address>:kits     → set of slugs that wallet claimed
 *   subdomain:pending-mint:<slug> → { mint, lastValidBlockHeight, owner } of the
 *                                last prepared deploy (7 day TTL)
 *   subdomain:deploy-lock:<slug>  → held during one prepare-create or sync (60 s TTL)
 *
 * No TTL on the owner or mirror keys — claims are durable until the owner
 * releases the slug or we delete it administratively.
 */

import { Redis } from '@upstash/redis'
import { hasMarkup } from '@/lib/markup'
import type { ForgeAgent, GeneratedProject } from './types'
import { parsePendingDeploy, type PendingDeploy } from './pump/pending-deploy'
import { parseLaunchKey, type LaunchKey } from './pump/launch-key'

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'mail',
  'ftp',
  'blog',
  'dev',
  'staging',
  'preview',
  'docs',
  'help',
  'status',
  'cdn',
  'assets',
  'static',
  'p',
  'products',
  'forge',
  'staking',
  'rewards',
  'privacy',
  'demo',
  'me',
  'you',
  'solborn',
  'kit',
  'kits',
  'discover',
])

// Format mirrors the human-readable URL slug: lowercase alphanumerics + hyphens,
// must start and end with [a-z0-9], 3-32 chars. Strict to keep DNS-safe and
// avoid lookalike attacks (no underscores or capitals).
const SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/

export type SubdomainValidationError = 'too-short' | 'too-long' | 'invalid-format' | 'reserved'

export function validateSubdomain(slug: string): SubdomainValidationError | null {
  if (slug.length < 3) return 'too-short'
  if (slug.length > 32) return 'too-long'
  if (!SUBDOMAIN_RE.test(slug)) return 'invalid-format'
  if (RESERVED_SUBDOMAINS.has(slug)) return 'reserved'
  return null
}

/**
 * Public mirror — exactly what visitors of <slug>.solborn.xyz need to render
 * the product page without access to the original local store. Mirrors are
 * deliberately a SUBSET of the agent+project graph (no XP, no streaks, no
 * private trainer wallets) so we don't leak personal usage data.
 */
export interface ProductMirror {
  /** When this snapshot was pushed by the owner. */
  syncedAt: number
  /** Agent snapshot for header (name, emoji, stage, personality + traits). */
  agent: {
    id: string
    name: string
    emoji: string
    stage: ForgeAgent['stage']
    xp: number
    personality: string
    traits: ForgeAgent['traits']
    totalInteractions: number
    createdAt: number
    walletAddress?: string
  }
  /** Project snapshot — same shape as GeneratedProject minus owner-only bits. */
  project: GeneratedProject
  /**
   * Was the owner wallet holding ≥ SBORN_HOLDER_MIN_TOKENS at claim/sync time?
   * Cached on the mirror so /discover doesn't hit the SBORN RPC for every card.
   * Refreshed whenever the owner Republishes — slightly stale between syncs,
   * which is fine for a featured-row signal (and re-tightens on next edit).
   */
  ownerIsHolder?: boolean
}

let cached: Redis | null = null

/**
 * Lazy singleton. Throws if env vars are missing — callers should guard with
 * isRedisConfigured() and degrade gracefully (subdomain feature simply won't
 * work, but the rest of the app keeps running).
 */
export function getRedis(): Redis {
  if (cached) return cached
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) {
    throw new Error('Upstash Redis env vars are missing')
  }
  cached = new Redis({ url, token })
  return cached
}

export function isRedisConfigured(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)
}

const ownerKey = (slug: string) => `subdomain:owner:${slug}`
const mirrorKey = (slug: string) => `subdomain:mirror:${slug}`

/**
 * Sorted set indexing every claimed slug by its claim timestamp.
 * Score = claimedAt ms, Member = slug.
 *
 * Used by /discover to list recently-claimed subdomains without scanning
 * every key. The score never changes after the initial claim, so the
 * order is "newest claims first" — not "newest edits first". That's
 * deliberate: a creator tweaking copy daily shouldn't keep monopolising
 * the top of the feed.
 */
export const SUBDOMAINS_INDEX_KEY = 'subdomains:index'

/**
 * Read the public mirror by subdomain. Returns null if no claim exists or
 * the mirror was deleted.
 */
export async function getProductMirror(slug: string): Promise<ProductMirror | null> {
  const redis = getRedis()
  const raw = await redis.get<ProductMirror | string>(mirrorKey(slug))
  return storedMirror(raw)
}

/**
 * A stored mirror as an object. One with HTML in its texts counts as missing:
 * it was saved around the site's own forms (see lib/markup).
 */
export function storedMirror(raw: ProductMirror | string | null): ProductMirror | null {
  if (!raw) return null
  let mirror: ProductMirror
  // @upstash/redis auto-deserialises JSON when stored via .set(...) with an
  // object. But if someone writes a stringified payload manually we still want
  // to handle it gracefully.
  try {
    mirror = typeof raw === 'string' ? (JSON.parse(raw) as ProductMirror) : raw
  } catch {
    return null
  }
  return hasMarkup(mirror) ? null : mirror
}

/**
 * Atomically claim a subdomain for an owner wallet. Returns false if the
 * slug is already owned by someone else (caller surfaces "taken"). The
 * mirror itself is written separately by setProductMirror so the two
 * operations stay independent — a claim without a synced mirror still
 * resolves but renders an "in progress" placeholder.
 *
 * On successful claim we also ZADD the slug to the recency index so
 * /discover picks it up. The order of operations matters: SETNX first
 * (atomic claim), then ZADD (best-effort index update). If ZADD fails
 * the slug is still claimed, just won't show in /discover until an ops
 * script rebuilds the index.
 */
export async function claimSubdomain(slug: string, ownerWallet: string): Promise<boolean> {
  const redis = getRedis()
  // SET with NX = only set if key doesn't exist. Returns "OK" on success, null otherwise.
  const result = await redis.set(ownerKey(slug), ownerWallet, { nx: true })
  if (result !== 'OK') return false
  try {
    await redis.zadd(SUBDOMAINS_INDEX_KEY, { score: Date.now(), member: slug })
  } catch (e) {
    console.warn('[redis] zadd to subdomain index failed', e instanceof Error ? e.message : e)
  }
  return true
}

/**
 * Look up the owner of a slug. Used by /api/subdomain/sync to verify the
 * caller is the rightful claimer before overwriting their mirror.
 */
export async function getSubdomainOwner(slug: string): Promise<string | null> {
  const redis = getRedis()
  return redis.get<string>(ownerKey(slug))
}

const pendingMintKey = (slug: string) => `subdomain:pending-mint:${slug}`

/**
 * How long a prepared deploy stays on record. Long, so a deploy that landed
 * without its post-deploy sync can still be recorded days later by sync or
 * prepare-create. A record whose blockhash expired unlanded blocks nothing:
 * see decidePendingDeploy.
 */
export const PENDING_MINT_TTL_SECONDS = 7 * 24 * 60 * 60

/** The last prepared deploy for this slug, if still within its TTL. */
export async function getPendingDeploy(slug: string): Promise<PendingDeploy | null> {
  return parsePendingDeploy(await getRedis().get<unknown>(pendingMintKey(slug)))
}

const deployLockKey = (slug: string) => `subdomain:deploy-lock:${slug}`

/**
 * Lock lifetime. Workers does not enforce maxDuration, so prepare-create
 * checks its own elapsed time against this before recording a deploy, and
 * every server RPC call times out after 5 s (server-rpc.ts).
 */
export const DEPLOY_LOCK_TTL_SECONDS = 60

/**
 * Take the per-slug deploy lock (SET NX EX), shared by prepare-create and
 * sync. Returns a token to pass to releaseDeployLock, or null when held.
 */
export async function acquireDeployLock(slug: string): Promise<string | null> {
  const redis = getRedis()
  const token = crypto.randomUUID()
  const result = await redis.set(deployLockKey(slug), token, { nx: true, ex: DEPLOY_LOCK_TTL_SECONDS })
  if (result === 'OK') return token
  // The first SET may have succeeded with its response lost, and the client's
  // retry then failed on NX: the lock is ours if it holds our token.
  return (await redis.get<string>(deployLockKey(slug))) === token ? token : null
}

// Write KEYS[2] only while KEYS[1] (the lock) still holds our token, in one
// step, so a write delayed past the lock's expiry (slow call, client retry)
// cannot land on top of another request's work. ARGV[3] is a TTL or "".
const SET_IF_LOCKED_SCRIPT = `if redis.call("GET", KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[3] ~= "" then redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[3]) else redis.call("SET", KEYS[2], ARGV[2]) end
return 1`

/** KEYS and ARGV for SET_IF_LOCKED_SCRIPT, kept apart so a test can pin the layout. */
export function setIfLockedArgs(
  slug: string,
  token: string,
  key: string,
  value: unknown,
  ttlSeconds?: number,
): { keys: string[]; args: string[] } {
  return {
    keys: [deployLockKey(slug), key],
    args: [token, JSON.stringify(value), ttlSeconds ? String(ttlSeconds) : ''],
  }
}

async function setIfLocked(slug: string, token: string, key: string, value: unknown, ttlSeconds?: number): Promise<boolean> {
  const { keys, args } = setIfLockedArgs(slug, token, key, value, ttlSeconds)
  const result = await getRedis().eval(SET_IF_LOCKED_SCRIPT, keys, args)
  return Number(result) === 1
}

/** setPendingDeploy, but only while we hold the deploy lock. False = lock lost, nothing written. */
export function setPendingDeployLocked(slug: string, token: string, pending: PendingDeploy): Promise<boolean> {
  return setIfLocked(slug, token, pendingMintKey(slug), pending, PENDING_MINT_TTL_SECONDS)
}

/** Longer than a blockhash lives (~90 s), so the key outlasts any launch it could sign. */
const LAUNCH_KEY_TTL_SECONDS = 180
const launchKeyKey = (slug: string) => `subdomain:launch-key:${slug}`
const cosignedKey = (slug: string) => `subdomain:cosigned:${slug}`

/**
 * The mint key of a launch the wallet hasn't signed yet. takeKey removes it in
 * the same step, so it signs at most one transaction, and a key taken by
 * prepare-create means the earlier launch can never land.
 */
export const launchStore = {
  /** Only while we hold the deploy lock. False = lock lost, nothing written. */
  setKeyLocked: (slug: string, token: string, key: LaunchKey) =>
    setIfLocked(slug, token, launchKeyKey(slug), key, LAUNCH_KEY_TTL_SECONDS),
  peekKey: async (slug: string) => parseLaunchKey(await getRedis().get<unknown>(launchKeyKey(slug))),
  takeKey: async (slug: string) => parseLaunchKey(await getRedis().getdel<unknown>(launchKeyKey(slug))),
  saveCosigned: async (slug: string, txBase64: string) => {
    await getRedis().set(cosignedKey(slug), { tx: txBase64 }, { ex: LAUNCH_KEY_TTL_SECONDS })
  },
  cosigned: async (slug: string) => (await getRedis().get<{ tx?: string }>(cosignedKey(slug)))?.tx ?? null,
}

/** setProductMirror, but only while we hold the deploy lock. False = lock lost, nothing written. */
export function setProductMirrorLocked(slug: string, token: string, mirror: ProductMirror): Promise<boolean> {
  return setIfLocked(slug, token, mirrorKey(slug), mirror)
}

// Compare-and-delete in one step, so a lock that expired and was retaken
// by another request is never released by us.
const RELEASE_LOCK_SCRIPT = `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end`

/** Release the lock if it is still ours (it may have expired and been retaken). */
export async function releaseDeployLock(slug: string, token: string): Promise<void> {
  await getRedis().eval(RELEASE_LOCK_SCRIPT, [deployLockKey(slug)], [token])
}

const walletKitsKey = (wallet: string) => `wallet:${wallet}:kits`

/** Remember that this wallet claimed this slug, so its kits can be listed on any device. */
export async function addWalletSlug(wallet: string, slug: string): Promise<void> {
  await getRedis().sadd(walletKitsKey(wallet), slug)
}

/** Every slug this wallet has claimed (unordered). */
export async function getWalletSlugs(wallet: string): Promise<string[]> {
  const items = await getRedis().smembers(walletKitsKey(wallet))
  return Array.isArray(items) ? items : []
}

/**
 * Write or overwrite a mirror. Caller MUST have verified ownership first.
 */
export async function setProductMirror(slug: string, mirror: ProductMirror): Promise<void> {
  const redis = getRedis()
  await redis.set(mirrorKey(slug), mirror)
}

/**
 * Release a subdomain — frees the slug for someone else to claim. Currently
 * unused in the UI but kept for ops scripts and tests.
 */
export async function releaseSubdomain(slug: string): Promise<void> {
  const redis = getRedis()
  await redis.del(ownerKey(slug), mirrorKey(slug), pendingMintKey(slug), launchKeyKey(slug), cosignedKey(slug))
  try {
    await redis.zrem(SUBDOMAINS_INDEX_KEY, slug)
  } catch (e) {
    console.warn('[redis] zrem from subdomain index failed', e instanceof Error ? e.message : e)
  }
}

/**
 * Return up to `limit` most-recently-claimed subdomain slugs starting at
 * `offset` (oldest of the page). Used by /discover for paginated listing.
 *
 * ZREVRANGE returns highest-score members first, so we get newest claims
 * at the top with no extra sorting work on the page side.
 */
export async function listRecentSubdomains(
  limit: number,
  offset = 0
): Promise<string[]> {
  const redis = getRedis()
  // upstash @1.x returns string[] for zrange with rev=true
  const items = await redis.zrange<string[]>(
    SUBDOMAINS_INDEX_KEY,
    offset,
    offset + limit - 1,
    { rev: true }
  )
  return Array.isArray(items) ? items : []
}

/**
 * Total number of claimed subdomains. Cached at the call site if needed —
 * we keep the helper itself simple (one Redis round-trip).
 */
export async function countSubdomains(): Promise<number> {
  const redis = getRedis()
  return redis.zcard(SUBDOMAINS_INDEX_KEY)
}

/** Owners aligned to the input order; a released slug maps to null. */
export async function getSubdomainOwnersBatch(slugs: string[]): Promise<(string | null)[]> {
  if (slugs.length === 0) return []
  const redis = getRedis()
  const pipeline = redis.pipeline()
  for (const slug of slugs) pipeline.get<string>(ownerKey(slug))
  return pipeline.exec<(string | null)[]>()
}

/**
 * Batch-fetch mirrors for a list of slugs. Used after listRecentSubdomains
 * to populate the /discover grid in a single round-trip.
 *
 * Returns mirrors aligned to the input order — missing entries (the slug
 * was released between index read and mirror read) map to null and the
 * caller filters them out.
 */
export async function getProductMirrorsBatch(
  slugs: string[]
): Promise<(ProductMirror | null)[]> {
  if (slugs.length === 0) return []
  const redis = getRedis()
  const pipeline = redis.pipeline()
  for (const slug of slugs) pipeline.get<ProductMirror | string>(mirrorKey(slug))
  const results = await pipeline.exec<(ProductMirror | string | null)[]>()
  return results.map(storedMirror)
}
