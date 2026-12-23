import test from 'node:test'
import assert from 'node:assert/strict'
import { setIfLockedArgs } from '@/lib/redis'

test('lock key first, target second; token, JSON value, TTL as args', () => {
  const { keys, args } = setIfLockedArgs('pepe', 'tok-1', 'subdomain:pending-mint:pepe', { mint: 'M' }, 604800)
  assert.deepEqual(keys, ['subdomain:deploy-lock:pepe', 'subdomain:pending-mint:pepe'])
  assert.deepEqual(args, ['tok-1', '{"mint":"M"}', '604800'])
})

test('no TTL is sent as an empty string', () => {
  const { args } = setIfLockedArgs('pepe', 'tok-1', 'subdomain:mirror:pepe', { a: 1 })
  assert.equal(args[2], '')
})
