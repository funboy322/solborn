import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanLanding, cleanThread, cutClaims, isUncheckedClaim } from '@/lib/ai/claims'
import type { LandingContent } from '@/lib/types'

const brief = {
  name: 'Winter Oak',
  ticker: 'OAK',
  tagline: 'it remembers every winter',
  vibe: 'patient',
  targetCommunity: 'people who plant trees',
  lore: 'the oak stands alone on the ridge.',
  edge: 'it was here first.',
}

test('catches the claims the models really made', () => {
  for (const s of [
    '$wintroak. the only coin that holds value while the market drops its leaves.',
    'no premine. no team bag. the supply is tbd.',
    'liquidity is locked on launch',
    '0% buy and sell tax',
    'we do not hold the majority.',
    'there are no ai generated images here.',
    'the community gathers at dawn, sharing stories.',
    'the brief does not specify any lockup.',
    'the launch is strictly fair and open to everyone.',
  ])
    assert.ok(isUncheckedClaim(s), s)
})

test('leaves stories and honest lines alone', () => {
  for (const s of [
    'the tax collector never found his cabin.',
    'it does not promise returns.',
    'he holds a rusty trowel and keeps digging.',
    'the market breathes, the trade continues.',
    'a memecoin on solana. no roadmap, just roots.',
    'the ships meet the fog at dawn.',
  ])
    assert.ok(!isUncheckedClaim(s), s)
})

test('cuts only the bad sentence, or falls back when nothing is left', () => {
  assert.equal(cutClaims('the oak stands on the ridge in the snow. no premine.', 'x'), 'the oak stands on the ridge in the snow.')
  assert.equal(cutClaims('no premine. no team bag.', 'a memecoin.'), 'a memecoin.')
})

test('a cleaned thread keeps seven posts and starts with the ticker', () => {
  const out = cleanThread({ tweets: Array(7).fill('no premine. no team bag.'), hashtags: [], generatedAt: 0 }, brief)
  assert.equal(out.tweets.length, 7)
  assert.ok(out.tweets[0].startsWith('$OAK'))
  assert.ok(out.tweets.every((t) => t && !isUncheckedClaim(t)))
})

test('money rows are replaced with plain ones', () => {
  const out = cleanLanding(
    {
      hero: { headline: '$OAK holds value', subhead: 'for patient people', ctaText: 'see it' },
      tokenomics: [
        { label: 'Liquidity', value: 'locked' },
        { label: 'Tax', value: '0%' },
        { label: 'Vibe', value: 'patient' },
      ],
      faq: [{ question: 'is there a premine?', answer: 'no.' }],
    } as unknown as LandingContent,
    brief,
  )
  assert.deepEqual(out.tokenomics?.map((r) => r.label), ['Vibe', 'Network', 'Type', 'Launched on'])
  assert.equal(out.hero.headline, '$OAK. it remembers every winter')
  assert.equal(out.faq?.[0].question, 'does the coin do anything?')
})
