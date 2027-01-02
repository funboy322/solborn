/** The wallet map: ties are facts, exchanges never make one, and the drawing keeps its circles apart. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JUPITER_LOCK, devMoves, type ParsedTx } from '@/lib/check'
import { devTies, findGroups, layoutMap, mapLines, supplyShares, walletLines, type CoinMap } from '@/lib/check-map'
import { firstSource } from '@/lib/check-map-server'
import { asParsed, type RawTx } from '@/lib/pump/wallet-txs'

const never = () => false
const map = (over: Partial<CoinMap> = {}): CoinMap => ({
  wallets: [
    { wallet: 'a', pct: 4, gotPct: 0, source: null },
    { wallet: 'b', pct: 3, gotPct: 0, source: null },
    { wallet: 'c', pct: 1, gotPct: 0, source: null },
  ],
  groups: [], dev: 'dev', supply: { pool: 60, locked: 11, dev: 0, programs: 0 }, poolName: 'PumpSwap pool', untraced: 0, readAt: 0,
  ...over,
})

test('wallets are tied when one started the other, or one outsider started two', () => {
  const sources = new Map([['a', 'dev'], ['b', 'a'], ['c', 'x'], ['d', 'x'], ['e', 'y'], ['f', null]])
  const g = findGroups(['a', 'b', 'c', 'd', 'e', 'f'], 'dev', sources, never)
  assert.deepEqual(g.map((x) => [x.source, x.from, x.members.join()]), [['dev', 'dev', 'a'], ['a', 'holder', 'b'], ['x', 'outside', 'c,d']])
})

test('an exchange that starts everyone is no tie, but the dev always is', () => {
  const sources = new Map([['dev', 'x'], ['a', 'x'], ['b', 'dev'], ['c', 'a']])
  assert.deepEqual(findGroups(['a', 'b', 'c'], 'dev', sources, () => true).map((g) => g.from), ['dev'])
})

test('a wallet started by the one that started the dev is tied to the dev', () => {
  const m = map({ groups: [{ source: 'x', from: 'outside', members: ['dev', 'b'] }, { source: 'y', from: 'outside', members: ['a', 'c'] }] })
  assert.deepEqual([...devTies(m)], ['b'])
  assert.deepEqual(mapLines(m), [
    'The same wallet sent the first SOL to the dev and to 1 wallet here. It holds 3%.',
    'The same wallet sent the first SOL to 2 wallets here. Together they hold 5%.',
  ])
})

test('wallets that could not be traced never read as clean', () => {
  assert.deepEqual(mapLines(map()), ['No ties found between the 3 biggest wallets and the dev.'])
  assert.deepEqual(mapLines(map({ untraced: 3 })), ['We couldn’t trace where the biggest wallets started.'])
  assert.deepEqual(mapLines(map({ untraced: 1 })), [
    'No ties found between 2 of the 3 biggest wallets and the dev.',
    'We couldn’t trace where 1 of the 3 biggest wallets started.',
  ])
})

test('coins from the dev show on the wallet and in the words', () => {
  const m = map({ wallets: [{ wallet: 'a', pct: 4, gotPct: 2, source: 'dev' }], groups: [{ source: 'dev', from: 'dev', members: ['a'] }] })
  assert.deepEqual(walletLines(m, 'a', (x) => x), ['The dev sent it 2% of supply.', 'Its first SOL came from the dev.'])
  assert.match(mapLines(m)[0], /^The dev sent coins to 1 wallet here/)
})

test('the strip adds up to the whole supply', () => {
  const s = supplyShares(map())
  assert.deepEqual(s.map((x) => x.key), ['pool', 'locked', 'top', 'rest'])
  assert.equal(s.reduce((n, x) => n + x.pct, 0), 100)
})

const raw = (rows: [string, number, number, boolean?][], err: unknown = null): RawTx => ({
  transaction: { message: { accountKeys: rows.map(([pubkey, , , signer]) => ({ pubkey, signer: Boolean(signer) })) } },
  meta: { err, preBalances: rows.map((r) => r[1]), postBalances: rows.map((r) => r[2]) },
})

test('the first SOL counts only when someone who signed sent it', () => {
  assert.equal(firstSource([raw([['x', 9, 5, true], ['w', 0, 4]])], 'w'), 'x')
  // A relay pays the fee; the one that lost the SOL is the sender.
  assert.equal(firstSource([raw([['relay', 9, 8, true], ['x', 90, 50, true], ['w', 0, 40]])], 'w'), 'x')
  // Coins sold into a pool: the pool didn't sign.
  assert.equal(firstSource([raw([['relay', 9, 8, true], ['pool', 90, 50], ['w', 0, 40]])], 'w'), null)
  // A failed one is passed over; SOL on top of SOL isn't the start.
  assert.equal(firstSource([raw([['y', 9, 5, true], ['w', 0, 4]], {}), raw([['x', 9, 5, true], ['w', 0, 4]])], 'w'), 'x')
  assert.equal(firstSource([raw([['x', 9, 5, true], ['w', 3, 7]])], 'w'), null)
})

test('the dev’s moves are listed newest first, with who got the coins', () => {
  const MINT = 'm'
  const tx = (timestamp: number, sol: number, rows: [string, number][], program?: string): ParsedTx => ({
    timestamp, signature: `s${timestamp}`, instructions: program ? [{ programId: program }] : [],
    accountData: [{ account: 'dev', nativeBalanceChange: sol, tokenBalanceChanges: rows.map(([userAccount, n]) => ({ userAccount, mint: MINT, rawTokenAmount: { tokenAmount: String(n) } })) }],
  })
  const m = devMoves(
    [
      tx(1, -9e8, [['dev', 500]]),
      tx(2, -5000, [['dev', -100], ['friend', 100]]),
      tx(3, 9e8, [['dev', -50], ['pool', 50]]),
      tx(4, -5000, [['dev', -200], ['vault', 200]], JUPITER_LOCK),
      tx(5, -5000, [['dev', 20]]),
    ],
    'dev', MINT, BigInt(1000), false,
  )
  assert.deepEqual(m.list.map((x) => x.what), ['got', 'locked', 'sold', 'sent', 'bought'])
  assert.deepEqual(m.gave, [{ to: 'friend', pct: 10 }])
  assert.equal(m.list[0].signature, 's5')
})

test('a raw transaction reads as a sale, with the closed account and the inner program seen', () => {
  const bal = (accountIndex: number, owner: string, amount: string) => ({ accountIndex, owner, mint: 'm', uiTokenAmount: { amount } })
  const p = asParsed({
    blockTime: 7,
    transaction: { signatures: ['sig'], message: { accountKeys: [{ pubkey: 'dev', signer: true }, { pubkey: 'ata' }, { pubkey: 'pool' }], instructions: [{ programId: 'router' }] } },
    meta: {
      err: null, preBalances: [10, 2, 5], postBalances: [90_000_010, 0, 5],
      preTokenBalances: [bal(1, 'dev', '400'), bal(2, 'pool', '100')], postTokenBalances: [bal(2, 'pool', '500')],
      innerInstructions: [{ instructions: [{ programId: 'amm' }] }],
    },
  })
  assert.deepEqual([p.signature, p.feePayer, p.timestamp, p.instructions?.map((i) => i.programId)], ['sig', 'dev', 7, ['router', 'amm']])
  const m = devMoves([p], 'dev', 'm', BigInt(1000), false)
  assert.deepEqual([m.sales, m.soldPct, m.list[0].what], [1, 40, 'sold'])
})

test('circles stay inside, apart from each other, and in the same place every time', () => {
  const wallets = Array.from({ length: 18 }, (_, i) => ({ wallet: `w${i}`, pct: 12 / (i + 1), gotPct: i === 3 ? 1 : 0, source: null }))
  const m = map({ wallets, groups: [{ source: 'x', from: 'outside', members: ['w1', 'w5', 'w9'] }, { source: 'dev', from: 'dev', members: ['w2'] }] })
  for (const [w, h] of [[1000, 640], [400, 480]]) {
    const spots = layoutMap(m, 11, w, h)
    assert.equal(spots.length, 21)
    assert.deepEqual(spots, layoutMap(m, 11, w, h))
    for (const s of spots) assert.ok(s.x >= s.r && s.y >= s.r && s.x <= w - s.r && s.y <= h - s.r, `${s.id} leaves the box`)
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r, `${a.id} covers ${b.id} at ${w}`)))
  }
})
