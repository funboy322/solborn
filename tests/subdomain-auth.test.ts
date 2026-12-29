import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import { buildSubdomainAuthMessage, signSubdomainAuth } from '@/lib/subdomain-auth'
import { claimAuthError } from '@/lib/claim-auth'
import { verifySubdomainAuth } from '@/lib/subdomain-auth-server'

function makeWallet() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const x = publicKey.export({ format: 'jwk' }).x as string
  const walletAddress = new PublicKey(Buffer.from(x, 'base64url')).toBase58()
  const signMessage = async (m: Uint8Array) => new Uint8Array(sign(null, Buffer.from(m), privateKey))
  return { walletAddress, signMessage }
}

test('accepts a fresh signature from the owner', async () => {
  const a = makeWallet()
  const auth = await signSubdomainAuth(a, 'sync', 'harmonia')
  assert.equal(verifySubdomainAuth('sync', 'harmonia', a.walletAddress, auth), null)
})

test('rejects the signature for another slug, action or wallet', async () => {
  const a = makeWallet()
  const b = makeWallet()
  const auth = await signSubdomainAuth(a, 'sync', 'harmonia')
  assert.equal(verifySubdomainAuth('sync', 'evil', a.walletAddress, auth), 'auth-invalid')
  assert.equal(verifySubdomainAuth('claim', 'harmonia', a.walletAddress, auth), 'auth-invalid')
  assert.equal(verifySubdomainAuth('sync', 'harmonia', b.walletAddress, auth), 'auth-invalid')
})

test('rejects missing, garbage and expired signatures', async () => {
  const a = makeWallet()
  assert.equal(verifySubdomainAuth('sync', 'harmonia', a.walletAddress, undefined), 'auth-missing')
  assert.equal(
    verifySubdomainAuth('sync', 'harmonia', a.walletAddress, { issuedAt: Date.now(), signature: 'AAAA' }),
    'auth-invalid',
  )
  const old = Date.now() - 6 * 60_000
  const msg = new TextEncoder().encode(buildSubdomainAuthMessage('sync', 'harmonia', a.walletAddress, old))
  const signature = Buffer.from(await a.signMessage(msg)).toString('base64')
  assert.equal(
    verifySubdomainAuth('sync', 'harmonia', a.walletAddress, { issuedAt: old, signature }),
    'auth-expired',
  )
})

test('a claim accepts the claim or the launch signature, only for that slug and wallet', async () => {
  const a = makeWallet()
  const b = makeWallet()
  for (const action of ['claim', 'sync'] as const) {
    const auth = await signSubdomainAuth(a, action, 'harmonia')
    assert.equal(claimAuthError('harmonia', a.walletAddress, auth), null)
    assert.equal(claimAuthError('evil', a.walletAddress, auth), 'auth-invalid')
    assert.equal(claimAuthError('harmonia', b.walletAddress, auth), 'auth-invalid')
    const old = { ...auth, issuedAt: Date.now() - 6 * 60_000 }
    assert.equal(claimAuthError('harmonia', a.walletAddress, old), 'auth-expired')
  }
  assert.equal(claimAuthError('harmonia', a.walletAddress, undefined), 'auth-missing')
})
