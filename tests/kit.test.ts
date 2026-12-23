import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  coinPageUrl,
  kitFromMirror,
  kitMirror,
  kitProject,
  suggestSubdomain,
  threadAsText,
  type Kit,
} from '@/lib/kit'

const kit: Kit = {
  id: 'k1',
  idea: 'a frog that only buys the top',
  brief: {
    name: 'Top Frog',
    ticker: 'TOPFROG',
    tagline: 'he buys every top',
    vibe: 'self-aware loss porn',
    targetCommunity: 'exit liquidity veterans',
    lore: 'born on the top candle.',
    edge: 'everyone has been him.',
  },
  landing: {
    hero: { headline: 'h', subhead: 's', ctaText: 'Buy' },
    lore: ['p1', 'p2'],
    faq: [{ question: 'q', answer: 'a' }],
    cta: { headline: 'c', buttonText: 'Buy' },
    generatedAt: 1,
    txSignature: '',
  },
  thread: { tweets: ['one', 'two'], hashtags: ['frog', '#solana'], generatedAt: 1 },
  createdAt: 100,
  updatedAt: 200,
}

test('suggestSubdomain lowercases the ticker and pads short ones', () => {
  assert.equal(suggestSubdomain('TOPFROG'), 'topfrog')
  assert.equal(suggestSubdomain('PE'), 'pecoin')
  assert.equal(suggestSubdomain(''), 'coin')
})

test('kitMirror has what the claim route and prepare-create read', () => {
  const m = kitMirror({ ...kit, subdomain: 'topfrog' }, 'Wallet111')
  assert.equal(m.agent.id, 'k1')
  assert.equal(m.project.id, 'k1')
  assert.equal(m.agent.walletAddress, 'Wallet111')
  assert.equal(m.project.name, 'Top Frog')
  assert.equal(m.project.memecoinBrief?.ticker, 'TOPFROG')
  assert.equal(m.project.subdomain, 'topfrog')
  assert.deepEqual(m.project.landingContent, kit.landing)
  assert.deepEqual(m.project.launchThread, kit.thread)
})

test('kitProject carries the contract address after deploy', () => {
  const p = kitProject({ ...kit, contractAddress: 'Mint111', pumpFunUrl: 'https://pump.fun/coin/Mint111' })
  assert.equal(p.memecoinBrief?.contractAddress, 'Mint111')
  assert.equal(p.memecoinBrief?.pumpFunUrl, 'https://pump.fun/coin/Mint111')
})

const MINT = 'So11111111111111111111111111111111111111112'

test('kitFromMirror restores a kit claimed on another device', () => {
  const claimed: Kit = { ...kit, subdomain: 'topfrog', ownerWallet: 'Wallet111', contractAddress: MINT }
  const back = kitFromMirror('topfrog', kitMirror(claimed, 'Wallet111'))
  assert.ok(back)
  assert.equal(back.id, 'k1')
  assert.deepEqual(back.brief, kit.brief)
  assert.deepEqual(back.landing, kit.landing)
  assert.deepEqual(back.thread, kit.thread)
  assert.equal(back.subdomain, 'topfrog')
  assert.equal(back.ownerWallet, 'Wallet111')
  assert.equal(back.contractAddress, MINT)
  assert.equal(back.pumpFunUrl, `https://pump.fun/coin/${MINT}`)
})

test('kitFromMirror drops an invalid address and never reuses the stored link', () => {
  const m = kitMirror({ ...kit, contractAddress: 'not-a-mint', pumpFunUrl: 'https://evil.example/coin' }, 'Wallet111')
  const back = kitFromMirror('topfrog', m)
  assert.ok(back)
  assert.equal(back.contractAddress, undefined)
  assert.equal(back.pumpFunUrl, undefined)

  const withBadLink = kitMirror({ ...kit, contractAddress: MINT, pumpFunUrl: 'https://evil.example/coin' }, 'W')
  assert.equal(kitFromMirror('topfrog', withBadLink)?.pumpFunUrl, `https://pump.fun/coin/${MINT}`)
})

test('kitFromMirror skips mirrors without a landing or thread', () => {
  const m = kitMirror(kit, 'Wallet111')
  assert.equal(kitFromMirror('x', { ...m, project: { ...m.project, landingContent: undefined } }), null)
})

test('threadAsText separates posts and puts hashtags on the last one', () => {
  assert.equal(threadAsText(kit.thread), 'one\n\n---\n\ntwo\n\n#frog #solana')
})

test('coinPageUrl uses the subdomain in production and /p locally', () => {
  assert.equal(coinPageUrl('topfrog', true), 'https://topfrog.solborn.xyz')
  assert.equal(coinPageUrl('topfrog', false), '/p/topfrog')
})
