import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clientIp, hitRateLimit, type CounterStore } from '@/lib/rate-limit'

function memoryStore(): CounterStore & { ttl: Map<string, number>; expireCalls: number } {
  const counts = new Map<string, number>()
  const ttl = new Map<string, number>()
  const store = {
    ttl,
    expireCalls: 0,
    async incr(key: string) {
      const n = (counts.get(key) ?? 0) + 1
      counts.set(key, n)
      return n
    },
    async expire(key: string, seconds: number) {
      store.expireCalls++
      ttl.set(key, seconds)
      return 1
    },
  }
  return store
}

const HOUR = 60 * 60 * 1000

test('allows up to the limit inside one window, then refuses', async () => {
  const store = memoryStore()
  const now = 10 * HOUR + 15 * 60 * 1000 // 15 minutes into a window
  for (let i = 0; i < 10; i++) {
    const r = await hitRateLimit(store, 'ip:1.2.3.4', 10, HOUR, now)
    assert.equal(r.ok, true)
  }
  const blocked = await hitRateLimit(store, 'ip:1.2.3.4', 10, HOUR, now)
  assert.equal(blocked.ok, false)
  assert.equal(blocked.retryInMs, 45 * 60 * 1000)
})

test('every hit sets the expiry to the window length', async () => {
  const store = memoryStore()
  await hitRateLimit(store, 'a', 10, HOUR, 0)
  await hitRateLimit(store, 'a', 10, HOUR, 0)
  assert.equal(store.ttl.size, 1)
  assert.equal([...store.ttl.values()][0], 3600)
  assert.equal(store.expireCalls, 2)
})

test('a new window starts a new count', async () => {
  const store = memoryStore()
  for (let i = 0; i < 11; i++) await hitRateLimit(store, 'a', 10, HOUR, 0)
  const next = await hitRateLimit(store, 'a', 10, HOUR, HOUR)
  assert.equal(next.ok, true)
})

test('clientIp takes the first forwarded address', () => {
  const req = new Request('http://x', { headers: { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' } })
  assert.equal(clientIp(req), '9.9.9.9')
  assert.equal(clientIp(new Request('http://x')), 'unknown')
})

test('clientIp prefers the address Cloudflare reports', () => {
  const req = new Request('http://x', {
    headers: { 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9, 10.0.0.1' },
  })
  assert.equal(clientIp(req), '1.2.3.4')
})

test('visitorKey keeps IPv4 and cuts IPv6 to its /64', async () => {
  const { visitorKey } = await import('@/lib/rate-limit')
  assert.equal(visitorKey('203.0.113.7'), '203.0.113.7')
  assert.equal(visitorKey('2001:db8:abcd:12:1:2:3:4'), '2001:db8:abcd:12::/64')
  assert.equal(visitorKey('2001:db8:abcd:12::99'), '2001:db8:abcd:12::/64')
  assert.equal(visitorKey('2001:0DB8::1'), '2001:db8:0:0::/64')
  assert.equal(visitorKey('2001:db8:abcd:12:ffff::1'), visitorKey('2001:db8:abcd:12::2'))
})
