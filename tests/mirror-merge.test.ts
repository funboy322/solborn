import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keepDeployedFacts } from '@/lib/mirror-merge'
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
