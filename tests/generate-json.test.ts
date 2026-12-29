import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateJson, type Model } from '../src/lib/ai/generate-json'

const says = (text: string, seen: string[] = []): Model => ({ name: 'says', ask: async (p) => (seen.push(p), text) })
const refuses: Model = { name: 'refuses', ask: async () => { throw new Error('429') } }
const name = (x: unknown) => (typeof (x as { name?: unknown })?.name === 'string' ? (x as { name: string }).name : null)

test('a model over its limit, an empty answer and a wrong shape each move on to the next model', async () => {
  const seen: string[] = []
  const r = await generateJson('p', name, 10, [refuses, says('', seen), says('{"a":1}', seen), says('{"name":"ok"}', seen)])
  assert.deepEqual(r, { ok: true, value: 'ok' })
  assert.equal(seen[0], 'p')
  assert.match(seen[1], /not usable/)
})

test('the first good answer stops the chain', async () => {
  const seen: string[] = []
  await generateJson('p', name, 10, [says('{"name":"a"}'), says('{"name":"b"}', seen)])
  assert.equal(seen.length, 0)
})

test('the error says what went wrong last', async () => {
  assert.deepEqual(await generateJson('p', name, 10, [refuses]), { ok: false, error: 'llm-failed' })
  assert.deepEqual(await generateJson('p', name, 10, [says('nope'), refuses]), { ok: false, error: 'llm-bad-json' })
  assert.deepEqual(await generateJson('p', name, 10, [says('{}')]), { ok: false, error: 'shape-invalid' })
})
