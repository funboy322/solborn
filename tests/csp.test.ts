import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { contentSecurityPolicy, newNonce } from '@/lib/csp'
import { middleware } from '@/middleware'

const rule = (policy: string, name: string) => policy.split('; ').find((r) => r.startsWith(`${name} `)) ?? ''

test('only our files, the nonce and the sign-in bot check may run scripts', () => {
  assert.equal(rule(contentSecurityPolicy('abc', false), 'script-src'), "script-src 'self' 'nonce-abc' https://challenges.cloudflare.com")
  const policy = contentSecurityPolicy('abc', false)
  assert.doesNotMatch(rule(policy, 'script-src'), /unsafe|https:(\s|$)|data:|\*/)
  assert.equal(rule(policy, 'object-src'), "object-src 'none'")
  assert.equal(rule(policy, 'frame-ancestors'), "frame-ancestors 'none'")
  assert.doesNotMatch(policy, /http:/)
})

test('a nonce is new every time', () => {
  const seen = new Set(Array.from({ length: 50 }, newNonce))
  assert.equal(seen.size, 50)
  for (const n of seen) assert.match(n, /^[A-Za-z0-9+/]{22}==$/)
})

test('the page and the browser get the same policy, on the site and on coin pages', () => {
  for (const host of ['solborn.xyz', 'dad.solborn.xyz']) {
    const res = middleware(new NextRequest(`https://${host}/`, { headers: { host } }))
    const policy = res.headers.get('content-security-policy') ?? ''
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1]
    assert.ok(nonce)
    assert.equal(res.headers.get('x-middleware-request-content-security-policy'), policy)
    assert.equal(res.headers.get('x-middleware-request-x-nonce'), nonce)
    assert.equal(Boolean(res.headers.get('x-middleware-rewrite')?.endsWith('/p/dad')), host.startsWith('dad'))
  }
})
