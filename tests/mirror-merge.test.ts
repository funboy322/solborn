import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isValidMirror,
  keepDeployedFacts,
  MAX_MIRROR_BYTES,
  mergeIncomingMirror,
  mirrorTooLarge,
  stripDeployFacts,
} from '@/lib/mirror-merge'
import type { ProductMirror } from '@/lib/redis'
import type { GeneratedProject, MemecoinBrief } from '@/lib/types'

function mirror(
  project: Partial<GeneratedProject>,
  brief?: Partial<MemecoinBrief>,
): ProductMirror {
  return {
    syncedAt: 1,
    agent: {} as ProductMirror['agent'],
    project: {
      name: 'Name',
      tagline: 'Tagline',
      ...project,
      memecoinBrief: brief
        ? ({ ticker: 'TKR', vibe: 'v', targetCommunity: 't', lore: 'l', edge: 'e', ...brief } as MemecoinBrief)
        : undefined,
    } as GeneratedProject,
  }
}

const deployed = mirror(
  { name: 'Onchain Name' },
  { ticker: 'CHAIN', contractAddress: 'CA123', pumpFunUrl: 'https://pump.fun/coin/CA123' },
)

test('deployed coin keeps CA, pumpFunUrl, name and ticker; takes the new tagline', () => {
  const incoming = mirror({ name: 'Renamed', tagline: 'New tagline' }, { ticker: 'NEW' })
  const out = keepDeployedFacts(deployed, incoming)
  assert.equal(out.project.memecoinBrief?.contractAddress, 'CA123')
  assert.equal(out.project.memecoinBrief?.pumpFunUrl, 'https://pump.fun/coin/CA123')
  assert.equal(out.project.name, 'Onchain Name')
  assert.equal(out.project.memecoinBrief?.ticker, 'CHAIN')
  assert.equal(out.project.tagline, 'New tagline')
})

test('not deployed: incoming is returned unchanged', () => {
  const current = mirror({ name: 'Old' }, { ticker: 'OLD' })
  const incoming = mirror({ name: 'New' }, { ticker: 'NEW' })
  assert.deepEqual(keepDeployedFacts(current, incoming), incoming)
})

test('no stored mirror: incoming is returned unchanged', () => {
  const incoming = mirror({ name: 'New' }, { ticker: 'NEW' })
  assert.deepEqual(keepDeployedFacts(null, incoming), incoming)
})

test('incoming without a memecoinBrief gets the stored one', () => {
  const incoming = mirror({ name: 'New' })
  const out = keepDeployedFacts(deployed, incoming)
  assert.deepEqual(out.project.memecoinBrief, deployed.project.memecoinBrief)
})

// ---------------------------------------------------------------------------
// Shape check, size cap and the server-only deploy facts.

const MINT = 'So11111111111111111111111111111111111111112'
const OTHER = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'

function valid(extra: Record<string, unknown> = {}, brief?: Record<string, unknown>) {
  return {
    syncedAt: 1,
    agent: { id: 'a1' },
    project: { id: 'p1', name: 'Name', techStack: [], ...extra, ...(brief ? { memecoinBrief: brief } : {}) },
  }
}

test('isValidMirror accepts a minimal mirror', () => {
  assert.equal(isValidMirror(valid()), true)
  assert.equal(isValidMirror(valid({}, { ticker: 'TKR' })), true)
  assert.equal(isValidMirror({ agent: { id: 'a' }, project: { id: 'p' } }), true)
})

test('isValidMirror rejects missing ids and wrong field types', () => {
  assert.equal(isValidMirror(null), false)
  assert.equal(isValidMirror('x'), false)
  assert.equal(isValidMirror({ agent: { id: 'a' } }), false)
  assert.equal(isValidMirror({ project: { id: 'p' } }), false)
  assert.equal(isValidMirror({ agent: {}, project: { id: 'p' } }), false)
  assert.equal(isValidMirror({ agent: { id: 'a' }, project: {} }), false)
  assert.equal(isValidMirror({ agent: { id: 'a' }, project: [] }), false)
  assert.equal(isValidMirror(valid({ name: 42 })), false)
  assert.equal(isValidMirror(valid({ techStack: 'react' })), false)
  assert.equal(isValidMirror(valid({ memecoinBrief: 'x' })), false)
  assert.equal(isValidMirror(valid({}, { ticker: 7 })), false)
})

test('mirrorTooLarge caps the JSON at 64 KB', () => {
  assert.equal(mirrorTooLarge(valid()), false)
  assert.equal(mirrorTooLarge(valid({ description: 'x'.repeat(MAX_MIRROR_BYTES) })), true)
  // Multi-byte characters count as bytes, not characters.
  assert.equal(mirrorTooLarge(valid({ description: 'é'.repeat(MAX_MIRROR_BYTES / 2) })), true)
})

test('stripDeployFacts removes the address and link and keeps the rest', () => {
  const m = mirror({}, { ticker: 'TKR', contractAddress: MINT, pumpFunUrl: 'https://evil.example' })
  const out = stripDeployFacts(m)
  assert.equal(out.project.memecoinBrief?.contractAddress, undefined)
  assert.equal(out.project.memecoinBrief?.pumpFunUrl, undefined)
  assert.equal(out.project.memecoinBrief?.ticker, 'TKR')
  assert.equal('contractAddress' in (out.project.memecoinBrief ?? {}), false)
})

test('keepDeployedFacts survives an incoming mirror without a project', () => {
  const incoming = { syncedAt: 2, agent: {} } as unknown as ProductMirror
  const out = keepDeployedFacts(deployed, incoming)
  assert.equal(out.project.memecoinBrief?.contractAddress, 'CA123')
  assert.equal(out.project.name, 'Onchain Name')
})

const never = async () => {
  throw new Error('mintExists should not be called')
}

test('merge: a client-sent address is dropped when nothing is pending', async () => {
  const incoming = mirror({}, { ticker: 'TKR', contractAddress: MINT, pumpFunUrl: 'https://evil.example' })
  const out = await mergeIncomingMirror(null, incoming, { pendingMint: null, mintExists: never })
  assert.equal(out.project.memecoinBrief?.contractAddress, undefined)
  assert.equal(out.project.memecoinBrief?.pumpFunUrl, undefined)
})

test('merge: the pending mint is accepted once it exists on-chain, link set by the server', async () => {
  const incoming = mirror({}, { ticker: 'TKR', contractAddress: MINT, pumpFunUrl: 'https://evil.example' })
  const checked: string[] = []
  const out = await mergeIncomingMirror(mirror({}, { ticker: 'TKR' }), incoming, {
    pendingMint: MINT,
    mintExists: async (m) => {
      checked.push(m)
      return true
    },
  })
  assert.deepEqual(checked, [MINT])
  assert.equal(out.project.memecoinBrief?.contractAddress, MINT)
  assert.equal(out.project.memecoinBrief?.pumpFunUrl, `https://pump.fun/coin/${MINT}`)
  assert.equal(out.project.memecoinBrief?.ticker, 'TKR')
})

test('merge: the pending mint is refused when it is not on-chain', async () => {
  const incoming = mirror({}, { ticker: 'TKR', contractAddress: MINT })
  const out = await mergeIncomingMirror(null, incoming, { pendingMint: MINT, mintExists: async () => false })
  assert.equal(out.project.memecoinBrief?.contractAddress, undefined)
})

test('merge: an address other than the pending mint is refused without an RPC call', async () => {
  const incoming = mirror({}, { ticker: 'TKR', contractAddress: OTHER })
  const out = await mergeIncomingMirror(null, incoming, { pendingMint: MINT, mintExists: never })
  assert.equal(out.project.memecoinBrief?.contractAddress, undefined)
})

test('merge: a stored address always wins, even over the pending mint', async () => {
  const stored = mirror({ name: 'Onchain' }, { ticker: 'CHAIN', contractAddress: OTHER, pumpFunUrl: `https://pump.fun/coin/${OTHER}` })
  const incoming = mirror({ name: 'Renamed', tagline: 'new' }, { ticker: 'NEW', contractAddress: MINT })
  const out = await mergeIncomingMirror(stored, incoming, { pendingMint: MINT, mintExists: never })
  assert.equal(out.project.memecoinBrief?.contractAddress, OTHER)
  assert.equal(out.project.memecoinBrief?.pumpFunUrl, `https://pump.fun/coin/${OTHER}`)
  assert.equal(out.project.name, 'Onchain')
  assert.equal(out.project.tagline, 'new')
})

test('merge: on-chain check errors propagate so the route can fail', async () => {
  const incoming = mirror({}, { ticker: 'TKR', contractAddress: MINT })
  await assert.rejects(
    mergeIncomingMirror(null, incoming, {
      pendingMint: MINT,
      mintExists: async () => {
        throw new Error('rpc down')
      },
    }),
  )
})

test('a deployed coin keeps the picture it launched with', () => {
  const withPicture = mirror({ name: 'Onchain Name' }, { ticker: 'CHAIN', contractAddress: 'CA123', imageId: 'a'.repeat(24) })
  const swapped = keepDeployedFacts(withPicture, mirror({}, { imageId: 'b'.repeat(24) }))
  assert.equal(swapped.project.memecoinBrief?.imageId, 'a'.repeat(24))
  const added = keepDeployedFacts(deployed, mirror({}, { imageId: 'b'.repeat(24) }))
  assert.equal(added.project.memecoinBrief?.imageId, undefined)
})

test('a malformed picture id fails the shape check', () => {
  assert.equal(isValidMirror(mirror({ id: 'p' }, { imageId: '../x' })), false)
  const ok = mirror({ id: 'p' }, { imageId: 'c'.repeat(24) })
  ok.agent = { id: 'a' } as ProductMirror['agent']
  assert.equal(isValidMirror(ok), true)
})

test('recording the launch keeps the picture stored before deploy', async () => {
  const current = mirror({ name: 'N' }, { ticker: 'TKR', imageId: 'a'.repeat(24) })
  const incoming = mirror({ name: 'N' }, { ticker: 'TKR', imageId: 'b'.repeat(24), contractAddress: 'So11111111111111111111111111111111111111112' })
  const out = await mergeIncomingMirror(current, incoming, {
    pendingMint: 'So11111111111111111111111111111111111111112',
    mintExists: async () => true,
  })
  assert.equal(out.project.memecoinBrief?.contractAddress, 'So11111111111111111111111111111111111111112')
  assert.equal(out.project.memecoinBrief?.imageId, 'a'.repeat(24))
})
