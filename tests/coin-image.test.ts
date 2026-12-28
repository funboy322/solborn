import test from 'node:test'
import assert from 'node:assert/strict'
import { coinImagePath, coinImagePrompt, dailyAllowanceRetry, isImageId, newImageId } from '@/lib/coin-image'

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
  assert.match(p, /pixel art/)
  assert.match(p, /No text/)
  assert.doesNotMatch(p, /[<>\n]/)
})

test('prompt leads with the creator\'s own sentence', () => {
  const p = coinImagePrompt({ name: 'sleepy capy', idea: 'a sleepy capybara who only wakes up for green candles' })
  assert.match(p, /The character: a sleepy capybara who only wakes up for green candles\./)
})

test('with an idea, the tagline and lore stay out so the model does not letter them', () => {
  const p = coinImagePrompt({ name: 'Goose', idea: 'a goose in a tie.', tagline: 'Meeting at 9', lore: 'Bring bread' })
  assert.match(p, /The character: a goose in a tie\. One/)
  assert.doesNotMatch(p, /Meeting at 9|Bring bread/)
})

test('prompt survives an empty brief and caps long lore', () => {
  assert.match(coinImagePrompt({ name: '' }), /called a new coin\./)
  assert.ok(coinImagePrompt({ name: 'X', lore: 'y'.repeat(5000) }).length < 800)
})

test('a used-up daily allowance is told apart from other failures', () => {
  const at = Date.UTC(2026, 11, 28, 20, 0)
  const spent = new Error('4006: you have used up your daily free allocation of 10,000 neurons')
  assert.equal(dailyAllowanceRetry(spent, at), 4 * 60 * 60 * 1000)
  assert.equal(dailyAllowanceRetry(new Error('empty-image'), at), null)
})
