import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKit, kitErrorMessage } from '@/lib/kit-api'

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

test('a wallet that cannot sign gets its own sentence', () => {
  assert.equal(kitErrorMessage('wallet-cannot-sign'), 'Connect a wallet that can sign messages first.')
})

test('deploy-pending says how long to wait', () => {
  assert.equal(kitErrorMessage('deploy-pending', 12_300), 'Your last deploy may still land. Try again in 13 s.')
  assert.equal(kitErrorMessage('deploy-pending'), 'Your last deploy may still land. Try again in a minute.')
})

test('address-mismatch has its own sentence', () => {
  assert.match(kitErrorMessage('address-mismatch'), /different contract address/)
})

test('deploy preparation errors have plain sentences; stale-page ones say Republish', () => {
  for (const code of ['sdk-failed', 'ticker-missing', 'name-missing', 'mirror-not-found', 'dev-buy-too-large', 'invalid-pubkey']) {
    assert.doesNotMatch(kitErrorMessage(code), /Something went wrong/, code)
  }
  for (const code of ['ticker-missing', 'name-missing', 'mirror-not-found']) {
    assert.match(kitErrorMessage(code), /Republish first/, code)
  }
})

test('busy names the wait; lock-lost and address-not-shown have their own sentences', () => {
  assert.equal(kitErrorMessage('busy', 4_200), 'Another update is running. Try again in 5 s.')
  assert.equal(kitErrorMessage('busy'), 'Another update is running. Try again in a few seconds.')
  assert.equal(kitErrorMessage('lock-lost'), 'That took too long. Try again.')
  assert.equal(
    kitErrorMessage('address-not-shown'),
    "The page doesn't show this coin's address yet. Wait a minute and press Republish. If it still doesn't, check the coin on pump.fun and write to @solborn_xyz.",
  )
})

/** Answers fetch from a list and counts the calls. */
async function withAnswers(answers: [number, unknown][], run: () => Promise<void>) {
  const real = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async () => {
    const [status, body] = answers[Math.min(calls++, answers.length - 1)]
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  try {
    await run()
  } finally {
    globalThis.fetch = real
  }
  return calls
}

test('a kit the models failed is asked for once more', async () => {
  const calls = await withAnswers([[502, { error: 'llm-failed' }], [200, { brief: {} }]], async () => {
    assert.equal((await generateKit('a frog')).ok, true)
  })
  assert.equal(calls, 2)
})

test('a second model failure is shown, and a rate limit is never retried', async () => {
  const twice = await withAnswers([[502, { error: 'shape-invalid' }]], async () => {
    assert.deepEqual(await generateKit('a frog'), { ok: false, error: 'shape-invalid', retryInMs: undefined })
  })
  assert.equal(twice, 2)
  const once = await withAnswers([[429, { error: 'rate-limited', retryInMs: 5 }]], async () => {
    assert.equal((await generateKit('a frog')).ok, false)
  })
  assert.equal(once, 1)
})
