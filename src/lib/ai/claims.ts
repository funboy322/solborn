/**
 * The prompts ask the models not to promise things about a coin that nobody
 * has checked. They still do it now and then, so sentences like that are cut
 * here before a creator sees them. Only generated text goes through this,
 * never what the creator types.
 */

import type { LandingContent, LaunchTweetThread } from '@/lib/types'
import type { KitBrief } from './kit-prompt'

const CLAIMS: RegExp[] = [
  /\bpre-?min(e|es|ed)\b/i,
  /\bliquidity\b.{0,30}\b(lock|burn)|\b(lock|burn)(ed|s)?\b.{0,20}\bliquidity\b/i,
  /(\d ?%|\b(zero|no|buy|sell|transaction)\b).{0,14}\btax(es)?\b/i,
  /\b(team|devs?|insiders?)\b.{0,4}\b(bag|allocation|wallets?|tokens?|supply|holdings?)\b/i,
  /\b(we|team|devs?|creators?)\b.{0,12}\b(hold|own)\b.{0,12}\b(none|nothing|no|majority|zero)\b/i,
  /\baudit(s|ed)?\b/i,
  /\bfair(ly)?[- ]launch|\blaunch\b.{0,20}\bfair\b/i,
  /\b(hold|holds|holding|keep|keeps|retain|retains)\b (its |their |real )?value\b|\b(store of|steady|stable) value\b/i,
  /\bguarantee[ds]?\b|\bwill (pump|moon|rise|go up)\b/i,
  /\b(buy|get in|ape in)\b (now|early|before)\b/i,
  /\b(community|holders)\b.{0,12}\b(gathers?|meets?)\b/i,
  /\bsmart contract\b/i,
  /\bai[- ]generated\b/i,
  /\bthe brief\b|\bthis prompt\b/i,
]

export const isUncheckedClaim = (text: string) => CLAIMS.some((c) => c.test(text))

/** Cuts the sentences that claim too much; when too little is left, gives the fallback. */
export function cutClaims(text: string, fallback: string): string {
  if (!isUncheckedClaim(text)) return text
  const left = text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !isUncheckedClaim(s))
    .join(' ')
    .trim()
  return left.length >= 25 && !isUncheckedClaim(left) ? left : fallback
}

export function cleanBrief(b: KitBrief): KitBrief {
  return {
    ...b,
    tagline: cutClaims(b.tagline, ''),
    lore: cutClaims(b.lore, b.name.toLowerCase()),
    edge: cutClaims(b.edge, ''),
  }
}

const CHECK = 'compare the contract address on the coin page with the one on pump.fun before you swap.'

const firstLine = (b: KitBrief) => `$${b.ticker}. ${b.tagline || b.name.toLowerCase()}`

export function cleanThread(t: LaunchTweetThread, b: KitBrief): LaunchTweetThread {
  const safe = [
    firstLine(b),
    b.lore,
    b.targetCommunity ? `for ${b.targetCommunity}.` : b.lore,
    'a memecoin on solana, launched on pump.fun.',
    `contract dropping soon. ${CHECK}`,
    b.edge || b.lore,
    b.tagline || b.name.toLowerCase(),
  ].map((s) => s.slice(0, 280))
  return { ...t, tweets: t.tweets.map((s, i) => cutClaims(s, safe[i] ?? safe[6])) }
}

const ROWS = [
  { label: 'Network', value: 'Solana' },
  { label: 'Type', value: 'memecoin' },
  { label: 'Launched on', value: 'pump.fun' },
]
const MONEY_ROW = /supply|liquidity|\bdev\b|team|\btax|burn|premine|allocation|fair/i

export function cleanLanding(l: LandingContent, b: KitBrief): LandingContent {
  const good = l.tokenomics?.filter((r) => !MONEY_ROW.test(r.label) && !isUncheckedClaim(`${r.label} ${r.value}`))
  const labels = new Set(good?.map((r) => r.label.toLowerCase()))
  const rows = good && [...good, ...ROWS.filter((r) => !labels.has(r.label.toLowerCase()))].slice(0, 4)
  return {
    ...l,
    hero: {
      ...l.hero,
      headline: cutClaims(l.hero.headline, firstLine(b)),
      subhead: cutClaims(l.hero.subhead, b.tagline || b.lore),
    },
    ...(l.lore ? { lore: l.lore.map((p) => cutClaims(p, b.lore)) } : {}),
    ...(rows ? { tokenomics: rows } : {}),
    ...(l.howToBuy ? { howToBuy: l.howToBuy.map((s) => ({ ...s, body: cutClaims(s.body, CHECK) })) } : {}),
    ...(l.faq
      ? {
          faq: l.faq.map((f) =>
            isUncheckedClaim(f.question)
              ? { question: 'does the coin do anything?', answer: 'no. it is a memecoin. it has no product and promises nothing.' }
              : { ...f, answer: cutClaims(f.answer, 'it is a memecoin. it has no product and promises nothing.') },
          ),
        }
      : {}),
  }
}
