/**
 * Prints the launch funnel for the last 14 days: visits, kits written, kits
 * that failed to write (since 2026-12-27), coin
 * cards shared (since 2026-12-28), wallets
 * connected on a kit, launch forms opened (both since 2026-12-26), coin
 * pages saved, launch transactions handed out to sign, coins that went live,
 * and coins launched elsewhere that got a page through /bring. Since 2027-01-01
 * also browsers that opened /check and dev reports shown there.
 * Reads .env.local for the Redis credentials and prints no secrets.
 *   npx tsx scripts/funnel-report.mts
 */
import { readFileSync } from 'node:fs'

for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
}

const { getRedis } = await import('../src/lib/redis')
const { funnelKey } = await import('../src/lib/funnel')
const { FUNNEL_STEPS } = await import('../src/lib/funnel-steps')
const { dayOf } = await import('../src/lib/pet/state')

const redis = getRedis()
const today = dayOf(Date.now())
console.log(['day', ...FUNNEL_STEPS].map((s) => s.padEnd(12)).join(''))
for (let d = today - 13; d <= today; d++) {
  const row = ((await redis.hgetall(funnelKey(d))) ?? {}) as Record<string, string | number>
  const date = new Date(d * 86_400_000).toISOString().slice(0, 10)
  console.log([date, ...FUNNEL_STEPS.map((s) => String(row[s] ?? 0))].map((s) => s.padEnd(12)).join(''))
}
