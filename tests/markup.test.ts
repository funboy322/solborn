import test from 'node:test'
import assert from 'node:assert/strict'
import { hasMarkup } from '@/lib/markup'
import { isValidMirror } from '@/lib/mirror-merge'
import { chainCoin, cleanChainText } from '@/lib/bring'
import { storedMirror, type ProductMirror } from '@/lib/redis'
import { cleanEvent } from '@/lib/village/news'

const SCRIPT = '<script>alert(document.domain)</script>'
const IMG = '"><img src=x onerror=alert(1)>'

const page = (project: Record<string, unknown> = {}, ticker = 'CAT') => ({
  syncedAt: 1,
  agent: { id: 'k1', name: 'Cat' },
  project: { id: 'k1', name: 'Cat', techStack: [], ...project, memecoinBrief: { ticker } },
})

test('tags are found however deep, ordinary signs are not tags', () => {
  for (const bad of [SCRIPT, IMG, '</b>', '<!-- x -->', '<SVG onload=x>', { a: [{ b: SCRIPT }] }]) assert.equal(hasMarkup(bad), true)
  for (const ok of ['I <3 cats', 'a < b', '1 > 0', 'up -> only', '<<<>>>', '', null, 7, { a: ['x'] }]) assert.equal(hasMarkup(ok), false)
})

test('a page with HTML in any text is refused', () => {
  assert.equal(isValidMirror(page()), true)
  assert.equal(isValidMirror(page({ tagline: 'I <3 cats' })), true)
  assert.equal(isValidMirror(page({}, SCRIPT)), false)
  assert.equal(isValidMirror(page({}, '<CAT')), false)
  assert.equal(isValidMirror(page({ name: IMG })), false)
  assert.equal(isValidMirror(page({ landingContent: { faq: [{ question: 'q', answer: SCRIPT }] } })), false)
  assert.equal(isValidMirror({ ...page(), agent: { id: 'k1', name: IMG } }), false)
})

test('texts that are not text are refused', () => {
  for (const key of ['name', 'tagline', 'description']) assert.equal(isValidMirror(page({ [key]: { a: 1 } })), false)
})

test('a page saved with HTML before the check counts as missing', () => {
  const good = page() as unknown as ProductMirror
  const bad = page({ tagline: SCRIPT }) as unknown as ProductMirror
  assert.deepEqual(storedMirror(good), good)
  assert.deepEqual(storedMirror(JSON.stringify(good)), good)
  assert.equal(storedMirror(bad), null)
  assert.equal(storedMirror(JSON.stringify(bad)), null)
  assert.equal(storedMirror('not json'), null)
  assert.equal(storedMirror(null), null)
})

test('a brought coin cannot carry tags in from the chain', () => {
  assert.equal(cleanChainText(SCRIPT, 80), '')
  assert.equal(chainCoin({ name: IMG, symbol: 'CAT' }), null)
  assert.equal(chainCoin({ name: 'Cat', symbol: '<b>' }), null)
  assert.equal(chainCoin({ name: 'Cat', symbol: '<SCRIPT>alert(1)' }), null)
  assert.deepEqual(chainCoin({ name: 'Кот <3', symbol: '$кот', description: SCRIPT }), { name: 'Кот <3', ticker: 'КОТ', description: '' })
})

test('the Village Post skips a stored story with a tag for a ticker', () => {
  const story = { slug: 'x', from: null, to: 'eggs', at: 1 }
  assert.equal(cleanEvent({ ...story, ticker: '<SCRIPT>AL' }), null)
  assert.equal(cleanEvent({ ...story, ticker: 'CAT' })?.ticker, 'CAT')
})
