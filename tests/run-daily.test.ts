import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getJson } from '@/lib/run/daily-server'
import { GHOSTS, pickGhosts, rankScore, untilText } from '@/lib/run/daily'
import { BLOCK_W, buildLevel, practiceCandles, type Block } from '@/lib/run/level'
import { blockAt, startRun, step } from '@/lib/run/physics'
import { MAX_LOG, MAX_STEPS, isLog, recorder, replay, scoreOf } from '@/lib/run/replay'
import { LONGEST_WINDOW, candlesFrom, levelFrom, readEnough, tradeOf, worthReading, type Trade } from '@/lib/run/tape'

const levelOf = (seed: number) => buildLevel(practiceCandles(seed), 60)!

/** A clumsy player: jumps when something is ahead, for a seeded while. */
function play(level: Block[], seed: number) {
  const rec = recorder()
  const r = startRun(level)
  let held = false
  let until = 0
  for (let n = 0; n < MAX_STEPS && !r.over; n++) {
    const i = Math.floor((r.x + 16) / BLOCK_W)
    const ahead = blockAt(level, i)
    const here = blockAt(level, Math.floor(r.x / BLOCK_W))
    let press = false
    if (!held && r.ground && (ahead.gap || ahead.wick || ahead.h > here.h + 4)) {
      press = held = true
      until = n + 8 + ((n * seed) % 17)
    } else if (held && n >= until) held = false
    rec.note({ press, held })
    step(level, r, { press, held })
  }
  return { log: rec.log, score: scoreOf(level, r) }
}

test('a recorded run plays back to the same end', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const level = levelOf(seed * 31)
    const { log, score } = play(level, seed)
    // The server's copy has been through JSON.
    assert.deepEqual(replay(JSON.parse(JSON.stringify(level)), JSON.parse(JSON.stringify(log))), score)
  }
})

test('a tap shorter than one step still jumps in the replay', () => {
  const level = levelOf(3)
  const rec = recorder()
  const r = startRun(level)
  for (let n = 0; !r.over && n < 5000; n++) {
    const input = { press: n % 90 === 20, held: false }
    rec.note(input)
    step(level, r, input)
  }
  assert.deepEqual(replay(level, rec.log), scoreOf(level, r))
})

test('doing nothing ends, and changed presses give another score, not the claimed one', () => {
  const level = levelOf(8)
  assert.ok(replay(level, []))
  const { log, score } = play(level, 5)
  assert.notDeepEqual(replay(level, log.slice(0, Math.floor(log.length / 2))), score)
})

test('only lists of small whole numbers are logs', () => {
  assert.ok(isLog([]))
  assert.ok(isLog([4, 3, 80]))
  for (const bad of [null, {}, 'x', [1.5], [-1], ['1'], [null], [NaN], [1e9], Array(MAX_LOG + 1).fill(1)]) assert.ok(!isLog(bad), JSON.stringify(bad)?.slice(0, 40))
})

test('the board sorts by candles, then acorns, then who was first', () => {
  const day = 20000
  const at = (h: number) => day * 86400000 + h * 3600000
  assert.ok(rankScore(50, 0, day, at(23)) > rankScore(49, 12, day, at(0)))
  assert.ok(rankScore(50, 2, day, at(23)) > rankScore(50, 1, day, at(0)))
  assert.ok(rankScore(50, 2, day, at(1)) > rankScore(50, 2, day, at(2)))
  // Time never adds up to an acorn, also after midnight.
  assert.equal(Math.floor(rankScore(50, 2, day, at(0))), 50002)
  assert.equal(Math.floor(rankScore(50, 2, day, at(25))), 50002)
})

test('ghosts: the rival first, then you and those above you; the board spread for a newcomer', () => {
  assert.deepEqual(pickGhosts(0, null, null), [])
  assert.deepEqual(pickGhosts(1, null, null), [0])
  assert.deepEqual(pickGhosts(1, 0, null), [0])
  assert.deepEqual(pickGhosts(20, null, null), [0, 5, 10, 19])
  assert.deepEqual(pickGhosts(20, 9, null), [0, 7, 8, 9])
  assert.deepEqual(pickGhosts(20, 9, 15), [7, 8, 9, 15])
  for (let c = 0; c < 9; c++) for (let m = 0; m < c; m++) assert.ok(pickGhosts(c, m, null).length <= GHOSTS)
})

test('time left reads well', () => {
  assert.equal(untilText(1), '1 min')
  assert.equal(untilText(60 * 60000), '1 h')
  assert.equal(untilText(200 * 60000), '3 h 20 min')
})

const MINT = 'mint'
const POOL = 'pool'
const WSOL = 'So11111111111111111111111111111111111111112'
const swap = (at: number, coin: number, sol: number) => ({
  timestamp: at,
  transactionError: null,
  tokenTransfers: [
    { mint: MINT, tokenAmount: Math.abs(coin), fromUserAccount: coin < 0 ? POOL : 'u', toUserAccount: coin < 0 ? 'u' : POOL },
    { mint: WSOL, tokenAmount: Math.abs(sol), fromUserAccount: sol < 0 ? POOL : 'u', toUserAccount: sol < 0 ? 'u' : POOL },
  ],
})

test('trades are read from what moved through the pool or the curve', () => {
  assert.deepEqual(tradeOf(swap(5, -1000, 0.5), MINT, POOL), { at: 5, price: 0.0005, sol: 0.5 })
  assert.deepEqual(tradeOf(swap(5, 1000, -0.5), MINT, POOL), { at: 5, price: 0.0005, sol: 0.5 })
  const curve = { timestamp: 5, tokenTransfers: [swap(5, -1000, 1).tokenTransfers[0]], accountData: [{ account: POOL, nativeBalanceChange: 5e8 }] }
  assert.deepEqual(tradeOf(curve, MINT, POOL), { at: 5, price: 0.0005, sol: 0.5 })
  // Adding liquidity, a failed trade, dust, somebody else's trade, junk.
  assert.equal(tradeOf(swap(5, 1000, 0.5), MINT, POOL), null)
  assert.equal(tradeOf({ ...swap(5, -1000, 0.5), transactionError: 'x' }, MINT, POOL), null)
  assert.equal(tradeOf(swap(5, -1, 0.0000005), MINT, POOL), null)
  assert.equal(tradeOf(swap(5, -1000, 0.5), MINT, 'other'), null)
  for (const junk of [null, 3, {}, { timestamp: 1, tokenTransfers: 'x' }]) assert.equal(tradeOf(junk, MINT, POOL), null)
})

test('candles open where the last one closed', () => {
  const c = candlesFrom([{ at: 130, price: 4, sol: 1 }, { at: 10, price: 1, sol: 1 }, { at: 50, price: 3, sol: 2 }, { at: 40, price: 2, sol: 1 }], 60)
  assert.deepEqual(c, [[0, 1, 3, 1, 3, 4], [120, 3, 4, 3, 4, 1]])
})

test('a quiet coin looks further back, a dead one makes no chart', () => {
  const end = 10 * 86400
  const every = (gap: number, count: number): Trade[] => Array.from({ length: count }, (_, i) => ({ at: end - 60 - i * gap, price: 1 + (i % 7) / 10, sol: 1 }))
  assert.ok(levelFrom(every(900, 90), end)!.hours <= 24)
  assert.ok(levelFrom(every(3 * 3600, 50), end)!.hours > 48)
  assert.ok(levelFrom(every(6 * 3600, 27), end)!.hours > 120)
  assert.ok(levelFrom(every(20, 200), end)!.hours <= 2)
  assert.equal(levelFrom(every(900, 10), end), null)
  assert.equal(levelFrom([{ at: end + 5, price: 1, sol: 1 }], end), null)
  assert.ok(!readEnough([], end))
  assert.ok(!readEnough(every(900, 40), end))
  assert.ok(readEnough(every(900, 100), end))
})

test('a price source that says slow down is asked again, and gives up in the end', async (t) => {
  const answers = [429, 429, 200]
  const seen: (string | null)[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    seen.push(new Headers(init.headers).get('user-agent'))
    const status = answers.shift() ?? 429
    return new Response(status === 200 ? '[1]' : 'slow down', { status })
  })
  assert.deepEqual(await getJson('https://prices.test/a', [1, 1, 1]), [1])
  assert.equal(seen.length, 3)
  assert.ok(seen.every(Boolean))
  await assert.rejects(getJson('https://prices.test/a', [1, 1]), /HTTP 429 from prices\.test/)
  assert.equal(seen.length, 6)
})

test('only what may be a trade is read in full', () => {
  const end = 10 * 86400
  const tx = (signature: string, blockTime: number | null, err: unknown = null) => ({ signature, blockTime, err })
  const bots = Array.from({ length: 60 }, (_, i) => tx(`bot${i}`, end - 500))
  const list = [tx('late', end + 5), tx('new', end - 10), tx('pair', end - 10), tx('failed', end - 20, { x: 1 }), ...bots, tx('untimed', null), tx('old', end - 86400), tx('ancient', end - LONGEST_WINDOW - 1)]
  assert.deepEqual(worthReading(list, end), ['new', 'pair', 'old'])
  assert.deepEqual(worthReading([], end), [])
})

test('a request with a body is a POST, also when it is asked again', async (t) => {
  const seen: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    seen.push([init.method, init.body])
    return new Response('{}', { status: seen.length === 1 ? 429 : 200 })
  })
  await getJson('https://prices.test/a', [1], { a: 1 })
  assert.deepEqual(seen, [['POST', '{"a":1}'], ['POST', '{"a":1}']])
})
