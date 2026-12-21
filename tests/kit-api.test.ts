import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kitErrorMessage } from '@/lib/kit-api'

test('rate limit message says when generation unlocks', () => {
  assert.equal(
    kitErrorMessage('rate-limited', 125_000),
    "You have used this hour's 10 generations. Try again in 3 min.",
  )
  assert.equal(
    kitErrorMessage('rate-limited'),
    "You have used this hour's 10 generations. Try again in 1 min.",
  )
})

test('known codes get a plain sentence', () => {
  assert.equal(kitErrorMessage('taken'), 'That address is taken. Pick another one.')
})

test('unknown codes still name the code', () => {
  assert.equal(kitErrorMessage('weird'), 'Something went wrong (weird). Try again.')
})
