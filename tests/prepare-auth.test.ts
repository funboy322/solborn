import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import { signSubdomainAuth } from '@/lib/subdomain-auth'
import { prepareAuthError } from '@/lib/pump/prepare-auth'

function makeWallet() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const x = publicKey.export({ format: 'jwk' }).x as string
  const walletAddress = new PublicKey(Buffer.from(x, 'base64url')).toBase58()
  const signMessage = async (m: Uint8Array) => new Uint8Array(sign(null, Buffer.from(m), privateKey))
  return { walletAddress, signMessage }
}

test('the sync signature the deploy modal collects also authorises prepare-create', async () => {
  const owner = makeWallet()
  const auth = await signSubdomainAuth(owner, 'sync', 'harmonia')
  assert.equal(prepareAuthError('harmonia', owner.walletAddress, auth), null)
  // The modal reuses it for the sync after the deploy, so checking it does not use it up.
  assert.equal(prepareAuthError('harmonia', owner.walletAddress, auth), null)
})

test('prepare-create refuses a call without a signature', () => {
  const owner = makeWallet()
  assert.equal(prepareAuthError('harmonia', owner.walletAddress, undefined), 'auth-missing')
})

test("a signature does not authorise another wallet's or another slug's deploy", async () => {
  const owner = makeWallet()
  const other = makeWallet()
  const auth = await signSubdomainAuth(owner, 'sync', 'harmonia')
  assert.equal(prepareAuthError('harmonia', other.walletAddress, auth), 'auth-invalid')
  assert.equal(prepareAuthError('other-coin', owner.walletAddress, auth), 'auth-invalid')
})

test('a claim signature or an expired one is refused', async () => {
  const owner = makeWallet()
  const claim = await signSubdomainAuth(owner, 'claim', 'harmonia')
  assert.equal(prepareAuthError('harmonia', owner.walletAddress, claim), 'auth-invalid')
  const old = { ...claim, issuedAt: Date.now() - 6 * 60 * 1000 }
  assert.equal(prepareAuthError('harmonia', owner.walletAddress, old), 'auth-expired')
})
