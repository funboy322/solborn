/**
 * What holders say about a coin on /check. Only a wallet that holds the coin
 * may write, once per coin, and each line shows what that wallet held when it
 * wrote and what it holds now. Safe for the browser.
 */

import { ago, cleanNote, pctText, type NoteError } from '@/lib/check'

/** The least a wallet must hold to write, in percent of supply. */
export const OPINION_MIN_PCT = 0.001
/** Kept per coin. Each reading of balances takes 100 accounts, one of them the coin itself. */
export const OPINIONS_MAX = 99

export interface Opinion {
  text: string
  /** Short form of the wallet. */
  by: string
  at: number
  /** Share of supply when it was written. */
  pct: number
  /** When the wallet first got the coin (ms), if its history could be read to the end. */
  since: number | null
  /** Share in the same token account now. Null: couldn't be read. */
  now: number | null
}

export const shortWallet = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

// The worst slurs only. Harsh words about a coin are fine.
const SLURS = /\b(n[i1]gg(?:er|a)s?|f[a4]gg?ots?|k[i1]kes?|tr[a4]nn(?:y|ies)|sp[i1]cs?|ch[i1]nks?)\b/i

export function cleanOpinion(input: unknown): { note: string } | { error: NoteError | 'opinion-slur' } {
  const cleaned = cleanNote(input)
  if ('note' in cleaned && SLURS.test(cleaned.note)) return { error: 'opinion-slur' }
  return cleaned
}

/** The text a wallet signs. A null opinion takes the earlier one back. */
export function opinionMessage(mint: string, wallet: string, text: string | null, issuedAt: number): string {
  return [
    text === null ? 'SolBorn: remove my opinion' : 'SolBorn: holder opinion',
    `Coin: ${mint}`,
    `Wallet: ${wallet}`,
    ...(text === null ? [] : [`Opinion: ${text}`]),
    `Issued: ${issuedAt}`,
  ].join('\n')
}

export function holdLine(o: Opinion, now: number): string {
  const since = o.since === null ? '' : `, first got it ${ago(o.since, now)}`
  if (o.now === null) return `held ${pctText(o.pct)} when writing${since}`
  if (o.now === 0) return `held ${pctText(o.pct)} when writing, has sold or moved all of it${since}`
  if (pctText(o.now) === pctText(o.pct)) return `holds ${pctText(o.now)}${since}`
  return `held ${pctText(o.pct)} when writing, holds ${pctText(o.now)} now${since}`
}

/** People who still hold come first, then the newest. */
export function sortOpinions(list: Opinion[]): Opinion[] {
  return [...list].sort((a, b) => Number(a.now === 0) - Number(b.now === 0) || b.at - a.at)
}
