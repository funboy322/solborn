/** /api/bring against an in-memory Redis, a real curve account with the creator swapped, and fake AI and KV bindings. */
import { test, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import { signSubdomainAuth } from '@/lib/subdomain-auth'

const MINT = 'CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump'
const CURVE =
  '17b7f83760d8ac60f36b9c0728ab03006051134207000000f3d389bb96ac020060a5ef45000000000080c6a47e8d030000d3e75c3b25bcedadf0191b57db02679c6bf081d03015dccc27ff8a89a360bd940000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ac23fc060000000000000000000000000000000000000082e3e61c00000000d3e75c3b25bcedadf0191b57db02679c6bf081d03015dccc27ff8a89a360bd94'

function makeWallet() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const walletAddress = new PublicKey(Buffer.from(publicKey.export({ format: 'jwk' }).x as string, 'base64url')).toBase58()
  return { walletAddress, signMessage: async (m: Uint8Array) => new Uint8Array(sign(null, Buffer.from(m), privateKey)) }
}

const creator = makeWallet()
const stranger = makeWallet()

const kv = new Map<string, unknown>()
const pictures = new Map<string, Uint8Array>()
let pictureOk = true
let verdict = 'SAFE'
let failMirrorWrite = false

/** The few Redis commands the route uses. */
function redis([name, ...a]: string[]): unknown {
  const set = () => (kv.get(a[0]) ?? kv.set(a[0], new Set<string>()).get(a[0])) as Set<string>
  switch (name.toLowerCase()) {
    case 'get': return kv.get(a[0]) ?? null
    case 'set':
      if (failMirrorWrite && a[0].startsWith('subdomain:mirror:')) throw new Error('write failed')
      if (a.some((x) => String(x).toLowerCase() === 'nx') && kv.has(a[0])) return null
      kv.set(a[0], String(a[1]))
      return 'OK'
    case 'del': return kv.delete(a[0]) ? 1 : 0
    case 'incr': kv.set(a[0], String(Number(kv.get(a[0]) ?? 0) + 1)); return Number(kv.get(a[0]))
    case 'sadd': set().add(a[1]); return 1
    case 'smembers': return [...((kv.get(a[0]) as Set<string> | undefined) ?? [])]
    case 'zadd': case 'expire': case 'hincrby': return 1
    default: throw new Error(`unexpected ${name}`)
  }
}

/** The client asks for base64 strings and decodes them, as Upstash sends them. */
function encoded(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(encoded)
  return typeof v === 'string' && v !== 'OK' ? Buffer.from(v).toString('base64') : v
}

const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  if (url.startsWith('https://redis.test')) {
    const cmd = JSON.parse(String(init?.body))
    try {
      if (url.endsWith('/pipeline')) return Response.json(cmd.map((c: string[]) => ({ result: encoded(redis(c)) })))
      return Response.json({ result: encoded(redis(cmd)) })
    } catch (e) {
      return Response.json({ error: String(e) }, { status: 400 })
    }
  }
  if (url.startsWith('https://images.pump.fun/')) {
    return pictureOk ? new Response(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1])) : new Response('', { status: 500 })
  }
  if (url.startsWith('https://rpc.test')) {
    const { method, id } = JSON.parse(String(init?.body))
    if (method === 'getAsset') {
      return Response.json({ result: { content: { metadata: { name: 'Goat', symbol: 'GOAT', description: 'A goat.' } } } })
    }
    if (method === 'getMultipleAccounts') {
      const data = Buffer.from(CURVE, 'hex')
      data.set(new PublicKey(creator.walletAddress).toBytes(), 49)
      const account = { data: [data.toString('base64'), 'base64'], executable: false, lamports: 1, rentEpoch: 0, owner: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P' }
      return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value: [account] } })
    }
  }
  return Response.json({ error: 'offline' }, { status: 400 })
}) as typeof fetch
after(() => { globalThis.fetch = realFetch })

process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'
process.env.HELIUS_RPC_URL = 'https://rpc.test/?api-key=x'
Object.assign(globalThis, {
  [Symbol.for('__cloudflare-context__')]: {
    env: {
      AI: { run: async () => ({ response: verdict }) },
      COIN_IMAGES: { get: async () => null, put: async (k: string, v: Uint8Array) => void pictures.set(k, v) },
    },
  },
})

beforeEach(() => {
  kv.clear()
  pictures.clear()
  pictureOk = true
  verdict = 'SAFE'
  failMirrorWrite = false
})

async function post(who: ReturnType<typeof makeWallet>, extra: Record<string, unknown> = {}, subdomain = 'goat') {
  const { POST } = await import('@/app/api/bring/route')
  const auth = await signSubdomainAuth(who, 'claim', subdomain)
  const body = { mint: MINT, subdomain, ownerWallet: who.walletAddress, tagline: 'baa', auth, ...extra }
  const res = await POST(new Request('https://solborn.xyz/api/bring', { method: 'POST', body: JSON.stringify(body) }) as never)
  return { status: res.status, body: (await res.json()) as Record<string, unknown> }
}
const written = () => [...kv.keys()].filter((k) => /^(subdomain|wallet):|^bring:lock/.test(k))

test('the creator gets a page with the coin as the chain has it', async () => {
  const r = await post(creator, { mirror: { project: { name: 'FAKE' } }, name: 'FAKE' })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  const mirror = JSON.parse(kv.get('subdomain:mirror:goat') as string)
  assert.equal(mirror.project.name, 'Goat')
  assert.equal(mirror.project.tagline, 'baa')
  assert.equal(mirror.project.memecoinBrief.ticker, 'GOAT')
  assert.equal(mirror.project.memecoinBrief.contractAddress, MINT)
  assert.equal(mirror.project.memecoinBrief.brought, true)
  assert.ok(pictures.has(`img:${mirror.project.memecoinBrief.imageId}`))
  assert.equal(kv.get('subdomain:owner:goat'), creator.walletAddress)
  assert.equal(kv.has(`bring:lock:${MINT}`), false)
})

test('nobody else can bring it, and nothing is written', async () => {
  assert.deepEqual(await post(stranger), { status: 403, body: { ok: false, error: 'not-creator' } })
  // The creator's address with someone else's signature.
  const r = await post(stranger, { ownerWallet: creator.walletAddress })
  assert.deepEqual(r, { status: 401, body: { ok: false, error: 'auth-invalid' } })
  assert.deepEqual(written(), [])
})

test('one coin, one page', async () => {
  await post(creator)
  const again = await post(creator, {}, 'goat-two')
  assert.equal(again.status, 409)
  assert.equal(again.body.error, 'already-here')
  assert.equal(again.body.subdomain, 'goat')
  assert.equal(kv.has('subdomain:owner:goat-two'), false)
})

test('a second request for the same coin waits its turn', async () => {
  kv.set(`bring:lock:${MINT}`, '1')
  assert.equal((await post(creator)).body.error, 'busy')
  assert.ok(kv.has(`bring:lock:${MINT}`), 'the other request keeps its lock')
})

test('an address someone holds, or a draft of your own, is not overwritten', async () => {
  kv.set('subdomain:owner:goat', stranger.walletAddress)
  assert.equal((await post(creator)).body.error, 'taken')
  kv.set('subdomain:owner:goat', creator.walletAddress)
  kv.set('subdomain:mirror:goat', '{"project":{"name":"draft"}}')
  assert.equal((await post(creator)).body.error, 'taken')
  assert.equal(kv.get('subdomain:mirror:goat'), '{"project":{"name":"draft"}}')
  assert.equal((await post(creator, {}, 'sborn')).body.error, 'reserved')
})

test('picture trouble: a failed copy saves nothing, a refused one leaves it off', async () => {
  pictureOk = false
  assert.equal((await post(creator)).body.error, 'picture-failed')
  assert.deepEqual(written(), [])
  const without = await post(creator, { withoutPicture: true })
  assert.equal(without.status, 200)

  kv.clear()
  pictureOk = true
  verdict = 'UNSAFE'
  const refused = await post(creator)
  assert.equal(refused.body.pictureRefused, true)
  assert.equal(pictures.size, 0)
  assert.equal(JSON.parse(kv.get('subdomain:mirror:goat') as string).project.memecoinBrief.imageId, undefined)
})

test('a try that lost its page write can be finished by trying again', async () => {
  failMirrorWrite = true
  assert.equal((await post(creator)).body.error, 'redis-error')
  assert.equal(kv.get('subdomain:owner:goat'), creator.walletAddress)
  failMirrorWrite = false
  assert.equal((await post(creator)).status, 200)
})

test('the preview shows the creator, and the page once there is one', async () => {
  const { GET } = await import('@/app/api/bring/route')
  const { NextRequest } = await import('next/server')
  const look = async () => (await GET(new NextRequest(`https://solborn.xyz/api/bring?mint=${MINT}`))).json()
  const before = await look()
  assert.equal(before.creator, creator.walletAddress)
  assert.equal(before.subdomain, null)
  await post(creator)
  assert.equal((await look()).subdomain, 'goat')
})
