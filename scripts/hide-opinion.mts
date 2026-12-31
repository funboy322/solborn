/**
 * Takes one holder's opinion off a coin's check page and stops that wallet
 * from writing again. Without a wallet it lists what is there.
 *   npx tsx scripts/hide-opinion.mts <mint> [wallet, or its short form as shown on the page]
 */
import { readFileSync } from 'node:fs'

for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
}

const { getRedis } = await import('../src/lib/redis')
const { shortWallet } = await import('../src/lib/opinions')

const [mint, who] = process.argv.slice(2)
if (!mint) throw new Error('usage: hide-opinion.mts <mint> [wallet]')
const redis = getRedis()
const all = (await redis.hgetall<Record<string, { text: string }>>(`check:said:${mint}`)) ?? {}
if (!who) {
  for (const [w, o] of Object.entries(all)) console.log(shortWallet(w), o.text)
} else {
  const hits = Object.keys(all).filter((w) => w === who || shortWallet(w) === who.replace('...', '…'))
  if (hits.length !== 1) throw new Error(`${hits.length} wallets match, nothing changed`)
  await redis.hdel(`check:said:${mint}`, hits[0])
  await redis.sadd('check:muted', hits[0])
  console.log('removed and muted', shortWallet(hits[0]))
}
