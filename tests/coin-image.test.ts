import test from 'node:test'
import assert from 'node:assert/strict'
import { coinImagePath, coinImagePrompt, isImageId, newImageId } from '@/lib/coin-image'

test('new ids pass the id check, junk does not', () => {
  const id = newImageId()
  assert.equal(isImageId(id), true)
  assert.notEqual(newImageId(), id)
  for (const bad of ['', '../etc/passwd', 'ABCDEF0123456789abcdef01', 'abc', 42, null]) {
    assert.equal(isImageId(bad), false)
  }
})

test('paths', () => {
  assert.equal(coinImagePath('a'.repeat(24)), `/api/coin-image/${'a'.repeat(24)}`)
  assert.equal(coinImagePath('a'.repeat(24), true), `https://solborn.xyz/api/coin-image/${'a'.repeat(24)}`)
})

test('prompt names the coin, keeps the house style and leaves out text', () => {
  const p = coinImagePrompt({ name: 'RocketBot', tagline: 'signed shills', lore: 'a grumpy robot\nwho signs <everything>' })
  assert.match(p, /called RocketBot\./)
  assert.match(p, /grumpy robot who signs everything/)
  assert.match(p, /vinyl toy/)
  assert.match(p, /No text/)
  assert.doesNotMatch(p, /[<>\n]/)
})

test('prompt leads with the creator\'s own sentence', () => {
  const p = coinImagePrompt({ name: 'sleepy capy', idea: 'a sleepy capybara who only wakes up for green candles' })
  assert.match(p, /The character: a sleepy capybara who only wakes up for green candles\./)
})

test('prompt survives an empty brief and caps long lore', () => {
  assert.match(coinImagePrompt({ name: '' }), /called a new coin\./)
  assert.ok(coinImagePrompt({ name: 'X', lore: 'y'.repeat(5000) }).length < 800)
})
