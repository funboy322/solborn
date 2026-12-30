/**
 * Requests of the day, acorns and hats. Pure: the server keeps the state,
 * the game and the API both use these rules.
 *
 * Every hatched coin pet asks for one thing a day, the same for everyone:
 *   feed  give it one of your snacks
 *   game  play Candles with it and catch REQUEST_GAME_SCORE
 *   find  it lost something near a neighbour's house: bring it back
 * Each finished request pays REQUEST_ACORNS, up to ACORNS_PER_DAY a day.
 * Acorns are points only: they buy hats for your own pet and nothing else.
 */

import type { PetStage } from '@/lib/pet/sprite'
import { BEAR_HAT } from './bear'
import { PARTY_ACORNS, PARTY_HAT } from './graduation'

export type RequestKind = 'feed' | 'game' | 'find'
export type ItemId = 'hat' | 'scarf' | 'ball' | 'sock' | 'bone'

export const REQUEST_ACORNS = 5
export const ACORNS_PER_DAY = 30
export const REQUEST_GAME_SCORE = 10
/** Acorns one coin's chart run pays a day, inside the same daily cap. */
export const RUN_ACORNS = 5

export const ITEMS: Record<ItemId, string> = {
  hat: 'hat',
  scarf: 'scarf',
  ball: 'ball',
  sock: 'sock',
  bone: 'bone',
}
const ITEM_IDS = Object.keys(ITEMS) as ItemId[]
const KINDS: readonly RequestKind[] = ['feed', 'game', 'find']

/** FNV-1a, so a coin's request is the same for every player on a day. */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Eggs don't ask for anything yet. */
export function asksToday(stage: PetStage): boolean {
  return stage > 0
}

export function requestKind(slug: string, day: number): RequestKind {
  return KINDS[hash(`${slug}:${day}`) % KINDS.length]
}

export function lostItem(slug: string, day: number): ItemId {
  return ITEM_IDS[hash(`item:${slug}:${day}`) % ITEM_IDS.length]
}

/**
 * Whose house the lost item lies by: another hatched coin, picked by the
 * day. null when there is no other coin, and then it lies on the coin's
 * own street, at the far end.
 */
export function lostNear(slug: string, day: number, hatched: readonly string[]): string | null {
  const others = hatched.filter((s) => s !== slug).sort()
  if (others.length === 0) return null
  return others[hash(`near:${slug}:${day}`) % others.length]
}

export function requestText(kind: RequestKind, ticker: string, item: ItemId, nearTicker: string | null): string {
  if (kind === 'feed') return `$${ticker} is hungry. Give it a snack.`
  if (kind === 'game') return `$${ticker} wants to play Candles. Catch ${REQUEST_GAME_SCORE}.`
  return nearTicker
    ? `$${ticker} lost its ${ITEMS[item]} near $${nearTicker}’s house. Bring it back.`
    : `$${ticker} lost its ${ITEMS[item]} at the far end of the street. Bring it back.`
}

export interface Hat {
  id: string
  name: string
  price: number
  /** Not for sale: where it comes from. */
  gift?: string
}

export const HATS: readonly Hat[] = [
  { id: 'cap', name: 'Blue cap', price: 10 },
  { id: 'flower', name: 'Flower', price: 15 },
  { id: 'bow', name: 'Bow', price: 15 },
  { id: 'beanie', name: 'Beanie', price: 20 },
  { id: 'party', name: 'Party hat', price: 25 },
  { id: 'straw', name: 'Straw hat', price: 35 },
  { id: 'crown', name: 'Crown', price: 60 },
  { id: PARTY_HAT, name: 'Graduation cap', price: 0, gift: 'Only from a graduation party' },
  { id: BEAR_HAT, name: 'Bear ears', price: 0, gift: 'Only for beating the weekly bear' },
  { id: 'og', name: 'OG hat', price: 0, gift: 'First 10 players only, on /pet' },
]

export function hatById(id: unknown): Hat | null {
  return HATS.find((h) => h.id === id) ?? null
}

/** A player's village state, as stored. */
export interface VillagePlayer {
  acorns: number
  /** Acorns earned on `day`. */
  earned: number
  /** Coins whose request was finished on `day`. */
  done: string[]
  /** The coin whose lost item the player carries today, if any. */
  carry: string | null
  day: number
  hats: string[]
  hat: string | null
  /** The number on their OG hat, when they have one. */
  og?: number
  /** Acorns each coin's chart run already paid on `day`. */
  ran?: Record<string, number>
}

export function freshPlayer(day: number): VillagePlayer {
  return { acorns: 0, earned: 0, done: [], carry: null, day, hats: [], hat: null }
}

/** Yesterday's progress resets at the start of a new day; acorns and hats stay. */
export function onDay(p: VillagePlayer, day: number): VillagePlayer {
  if (p.day === day) return p
  const next = { ...p, day, earned: 0, done: [], carry: null }
  delete next.ran
  return next
}

export type VillageError =
  | 'done'
  | 'wrong-request'
  | 'low-score'
  | 'not-carrying'
  | 'carrying-other'
  | 'no-hat'
  | 'owned'
  | 'not-owned'
  | 'too-few-acorns'

/** Finish a request. Pays acorns up to the daily cap; past it the request still counts as done. */
export function complete(p: VillagePlayer, slug: string): { player: VillagePlayer; earned: number } | { error: VillageError } {
  if (p.done.includes(slug)) return { error: 'done' }
  const earned = Math.max(0, Math.min(REQUEST_ACORNS, ACORNS_PER_DAY - p.earned))
  return {
    player: { ...p, done: [...p.done, slug], acorns: p.acorns + earned, earned: p.earned + earned, carry: p.carry === slug ? null : p.carry },
    earned,
  }
}

/** Pays for the acorns picked up on a chart run: the best run of the day counts, up to RUN_ACORNS a chart. */
export function payRun(p: VillagePlayer, slug: string, picked: number): { player: VillagePlayer; earned: number } {
  const before = p.ran?.[slug] ?? 0
  const want = Math.min(RUN_ACORNS, Math.max(0, Math.floor(picked) || 0)) - before
  const earned = Math.max(0, Math.min(want, ACORNS_PER_DAY - p.earned))
  if (earned === 0) return { player: p, earned }
  return { player: { ...p, acorns: p.acorns + earned, earned: p.earned + earned, ran: { ...p.ran, [slug]: before + earned } }, earned }
}

export function pickUp(p: VillagePlayer, slug: string): VillagePlayer | { error: VillageError } {
  if (p.done.includes(slug)) return { error: 'done' }
  if (p.carry && p.carry !== slug) return { error: 'carrying-other' }
  return { ...p, carry: slug }
}

export function buyHat(p: VillagePlayer, id: string): VillagePlayer | { error: VillageError } {
  const hat = hatById(id)
  if (!hat || hat.gift) return { error: 'no-hat' }
  if (p.hats.includes(hat.id)) return { error: 'owned' }
  if (p.acorns < hat.price) return { error: 'too-few-acorns' }
  return { ...p, acorns: p.acorns - hat.price, hats: [...p.hats, hat.id], hat: hat.id }
}

/** What a guest takes home from a graduation party: acorns, and the cap on its head. */
export function partyGift(p: VillagePlayer): VillagePlayer {
  const hats = p.hats.includes(PARTY_HAT) ? p.hats : [...p.hats, PARTY_HAT]
  return { ...p, acorns: p.acorns + PARTY_ACORNS, hats, hat: PARTY_HAT }
}

export function wearHat(p: VillagePlayer, id: string | null): VillagePlayer | { error: VillageError } {
  if (id === null) return { ...p, hat: null }
  if (!p.hats.includes(id)) return { error: 'not-owned' }
  return { ...p, hat: id }
}
