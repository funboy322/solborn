import { test } from 'node:test'
import assert from 'node:assert/strict'
import { broughtKit, chainCoin, cleanChainText, mintFromInput } from '@/lib/bring'
import { imageMime } from '@/lib/coin-image'
import { kitFromMirror, kitMirror } from '@/lib/kit'
import { isValidMirror, keepDeployedFacts, stripDeployFacts } from '@/lib/mirror-merge'
import type { ProductMirror } from '@/lib/redis'

const MINT = 'CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump'

test('finds the mint in an address or a pump.fun link', () => {
  for (const s of [
    MINT,
    `  ${MINT}\n`,
    `https://pump.fun/coin/${MINT}`,
    `https://www.pump.fun/coin/${MINT}?tab=chat`,
    `pump.fun/${MINT}`,
    `https://pump.fun/coin/${MINT}/`,
  ]) {
    assert.equal(mintFromInput(s), MINT, s)
  }
  for (const s of ['', 'goat', `https://evil.example/coin/${MINT}`, `https://pump.fun.evil.example/coin/${MINT}`, 'https://pump.fun/board']) {
    assert.equal(mintFromInput(s), null, s)
  }
})

test('chain text loses control and direction characters and keeps other scripts', () => {
  assert.equal(cleanChainText('a\u202Eb\n\tc\u200B', 20), 'ab c')
  assert.equal(cleanChainText('  狗  狗 ', 20), '狗 狗')
  assert.equal(cleanChainText('🐸🐸🐸', 2), '🐸🐸')
  assert.equal(cleanChainText(7, 20), '')
})

test('a coin needs a name and a ticker', () => {
  assert.deepEqual(chainCoin({ name: 'Fartcoin ', symbol: '$Fartcoin ', description: '' }), {
    name: 'Fartcoin',
    ticker: 'FARTCOIN',
    description: '',
  })
  assert.equal(chainCoin({ name: 'x', symbol: '$' }), null)
  assert.equal(chainCoin({ symbol: 'X' }), null)
  assert.equal(chainCoin(undefined), null)
})

function broughtMirror(): ProductMirror {
  const coin = { name: 'Goat', ticker: 'GOAT', description: 'A goat.' }
  const kit = broughtKit({ id: 'k1', coin, mint: MINT, tagline: 'baa', imageId: 'a'.repeat(24), now: 5 })
  const m = kitMirror({ ...kit, subdomain: 'goat' }, 'W')
  return { ...m, project: { ...m.project, memecoinBrief: { ...m.project.memecoinBrief!, brought: true } } }
}

test('a brought coin opens in the editor, live, with nothing invented', () => {
  const mirror = broughtMirror()
  assert.ok(isValidMirror(mirror))
  const kit = kitFromMirror('goat', mirror)
  assert.equal(kit?.contractAddress, MINT)
  assert.equal(kit?.brief.tagline, 'baa')
  assert.deepEqual(kit?.landing.lore, ['A goat.'])
  assert.deepEqual(kit?.landing.faq, [])
  assert.deepEqual(kit?.thread.tweets, [])
})

test('only the server marks a coin as brought, and an edit cannot unmark it', () => {
  const stored = broughtMirror()
  assert.equal(stripDeployFacts(stored).project.memecoinBrief?.brought, undefined)
  const kit = kitFromMirror('goat', stored)!
  const edit = stripDeployFacts(kitMirror({ ...kit, brief: { ...kit.brief, tagline: 'new', ticker: 'FAKE' } }, 'W'))
  const merged = keepDeployedFacts(stored, edit).project
  assert.equal(merged.memecoinBrief?.brought, true)
  assert.equal(merged.memecoinBrief?.contractAddress, MINT)
  assert.equal(merged.memecoinBrief?.ticker, 'GOAT')
  assert.equal(merged.tagline, 'new')
})

test('picture type comes from the bytes', () => {
  const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
  assert.equal(imageMime(bytes('\xff\xd8\xff\xe0')), 'image/jpeg')
  assert.equal(imageMime(bytes('\x89PNG\r\n')), 'image/png')
  assert.equal(imageMime(bytes('RIFF1234WEBPVP8 ')), 'image/webp')
  assert.equal(imageMime(bytes('<svg onload="x">')), null)
  assert.equal(imageMime(new Uint8Array()), null)
})
