import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseModelJson } from '@/lib/ai/parse-json'
import { normaliseLanding } from '@/lib/ai/normalise-landing'
import { normaliseThread } from '@/lib/ai/normalise-thread'

test('parseModelJson strips a code fence and returns null on junk', () => {
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 })
  assert.deepEqual(parseModelJson('  {"a":2}  '), { a: 2 })
  assert.equal(parseModelJson('here you go: {"a":1}'), null)
})

test('normaliseLanding pads to 4 FAQ items and needs a headline', () => {
  const out = normaliseLanding(
    {
      hero: { headline: '$TOPFROG buys the top', subhead: 's' },
      lore: ['one', 'two', 'three'],
      faq: [{ question: 'q', answer: 'a' }],
    },
    '',
  )
  assert.ok(out)
  assert.equal(out.faq.length, 4)
  assert.equal(out.lore?.length, 3)
  assert.equal(out.riskDisclosure, 'Memecoin. Not financial advice. Only trade what you can afford to lose.')
  assert.equal(normaliseLanding({ hero: { headline: '' } }, ''), null)
})

test('normaliseThread trims to 280 chars and pads to 7 tweets', () => {
  const long = 'x'.repeat(300)
  const out = normaliseThread({ tweets: ['$TOPFROG is live', long], hashtags: ['#Solana', 'memecoin'] })
  assert.ok(out)
  assert.equal(out.tweets.length, 7)
  assert.equal(out.tweets[1].length, 280)
  assert.deepEqual(out.hashtags, ['solana', 'memecoin'])
  assert.equal(normaliseThread({ tweets: [] }), null)
})
