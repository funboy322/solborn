import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sharePost, wrapLines } from '@/lib/kit-share'
import { isBrowserStep } from '@/lib/funnel-steps'

const measure = (s: string) => s.length

test('the post quotes the line and names the coin', () => {
  assert.equal(
    sharePost(' a frog  that only buys the top ', 'TOPFROG', 'solborn.xyz'),
    'i typed "a frog that only buys the top"\n\nand got a whole coin: $TOPFROG\n\nsolborn.xyz',
  )
})

test('the longest idea still fits a post', () => {
  const post = sharePost('x'.repeat(280), 'ABCDEFGHIJ', 'https://abcdefghijabcdefghijabcdefghij12.solborn.xyz')
  assert.ok(post.length <= 280, String(post.length))
  assert.match(post, /…"/)
})

test('text wraps by width and marks what was left out', () => {
  assert.deepEqual(wrapLines('one two three', 7, 3, measure), ['one two', 'three'])
  assert.deepEqual(wrapLines('one two three four', 7, 2, measure), ['one two', 'three…'])
  assert.deepEqual(wrapLines('abcdefghij', 5, 2, measure), ['abcd…'])
  assert.deepEqual(wrapLines('  ', 5, 2, measure), [])
  for (const l of wrapLines('aaaaaaa bbbbbbb ccccccc', 7, 2, measure)) assert.ok(l.length <= 7)
})

test('sharing is a step the browser may count', () => {
  assert.equal(isBrowserStep('share'), true)
  assert.equal(isBrowserStep('launched'), false)
  assert.equal(isBrowserStep('checkpage'), true)
  assert.equal(isBrowserStep('checked'), false)
})
