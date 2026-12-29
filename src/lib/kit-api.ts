/**
 * Browser-side calls for the launch kit, each returning a result instead of
 * throwing, plus the sentences shown for each error code.
 */

import type { KitBrief } from '@/lib/ai/kit-prompt'
import type { ProductMirror } from '@/lib/redis'
import { signSubdomainAuth } from '@/lib/subdomain-auth'
import type { LandingContent, LaunchTweetThread } from '@/lib/types'
import { kitFromMirror, kitMirror, type Kit } from '@/lib/kit'

export type ApiResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; retryInMs?: number }

type WalletSigner = Parameters<typeof signSubdomainAuth>[0]

async function request<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, init)
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) {
      return {
        ok: false,
        error: typeof data.error === 'string' ? data.error : `http-${res.status}`,
        retryInMs: typeof data.retryInMs === 'number' ? data.retryInMs : undefined,
      }
    }
    return { ok: true, value: data as T }
  } catch {
    return { ok: false, error: 'network' }
  }
}

export const getJson = <T>(url: string) => request<T>(url)

export const postJson = <T>(url: string, body: unknown) =>
  request<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

type WrittenKit = { brief: KitBrief; landing: LandingContent; thread: LaunchTweetThread }

/** The models failed, not the visitor: worth one more try before showing an error. */
const MODEL_ERRORS = new Set(['llm-failed', 'llm-bad-json', 'shape-invalid'])

export async function generateKit(idea: string): Promise<ApiResult<WrittenKit>> {
  const first = await postJson<WrittenKit>('/api/kit/generate', { idea })
  if (first.ok || !MODEL_ERRORS.has(first.error)) return first
  return postJson<WrittenKit>('/api/kit/generate', { idea })
}

export const regenerateLanding = (brief: KitBrief) =>
  postJson<{ landing: LandingContent }>('/api/kit/generate', { block: 'landing', brief })

export const drawCoinPicture = (brief: KitBrief, idea: string) =>
  postJson<{ imageId: string }>('/api/kit/image', { brief, idea })

/** The creator's own picture, already a square JPEG (see CoinPicture). */
export const uploadCoinPicture = (jpeg: Blob) =>
  request<{ imageId: string }>('/api/kit/image/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: jpeg,
  })

export const regenerateThread = (brief: KitBrief) =>
  postJson<{ thread: LaunchTweetThread }>('/api/kit/generate', { block: 'thread', brief })

/** contractAddress is the address the server stored (sync only; null when none). */
export interface MirrorWriteResult {
  ok: true
  contractAddress?: string | null
}

async function signedMirrorPost(
  signer: WalletSigner,
  action: 'claim' | 'sync',
  subdomain: string,
  kit: Kit,
): Promise<ApiResult<MirrorWriteResult>> {
  if (!signer.walletAddress || !signer.signMessage) return { ok: false, error: 'wallet-cannot-sign' }
  let auth
  try {
    auth = await signSubdomainAuth(signer, action, subdomain)
  } catch {
    return { ok: false, error: 'signature-declined' }
  }
  return postJson(`/api/subdomain/${action}`, {
    subdomain,
    ownerWallet: signer.walletAddress,
    mirror: kitMirror({ ...kit, subdomain }, signer.walletAddress),
    auth,
  })
}

/** Claim the address and write the first public mirror. One wallet signature. */
export const claimKit = (signer: WalletSigner, kit: Kit, subdomain: string) =>
  signedMirrorPost(signer, 'claim', subdomain, kit)

/** Push the current kit to its public page. One wallet signature. */
export function syncKit(signer: WalletSigner, kit: Kit): Promise<ApiResult<MirrorWriteResult>> {
  if (!kit.subdomain) return Promise.resolve({ ok: false, error: 'not-claimed' })
  return signedMirrorPost(signer, 'sync', kit.subdomain, kit)
}

/** Kits this wallet claimed, rebuilt from their public mirrors. */
export async function listWalletKits(wallet: string): Promise<ApiResult<Kit[]>> {
  const res = await request<{ kits: { subdomain: string; mirror: ProductMirror }[] }>(
    `/api/kits/by-wallet?wallet=${encodeURIComponent(wallet)}`,
  )
  if (!res.ok) return res
  const kits = res.value.kits
    .map((k) => kitFromMirror(k.subdomain, k.mirror))
    .filter((k): k is Kit => k !== null)
  return { ok: true, value: kits }
}

const MESSAGES: Record<string, string> = {
  'idea-length': 'Write between 3 and 280 characters.',
  'brief-invalid': 'Name, ticker or story is empty. Fill them in and try again.',
  'missing-key': 'Generation is switched off on the server right now.',
  'rate-limit-unavailable': 'Generation is paused on the server right now. Try again later.',
  'llm-failed': 'The model did not answer. Try again.',
  'llm-bad-json': 'The model returned something unreadable. Try again.',
  'shape-invalid': 'The model returned an incomplete kit. Try again.',
  network: 'Network error. Check your connection and try again.',
  taken: 'That address is taken. Pick another one.',
  'too-short': 'The address needs at least 3 characters.',
  'too-long': 'The address can be at most 32 characters.',
  'invalid-format': 'Use lowercase letters, digits and hyphens only.',
  reserved: 'That address is reserved. Pick another one.',
  'signature-declined': 'The wallet did not sign. Nothing was saved.',
  'auth-missing': 'The wallet did not sign. Nothing was saved.',
  'auth-expired': 'The signature expired. Try again.',
  'auth-invalid': 'The signature did not match this wallet.',
  'not-owner': 'This address belongs to another wallet.',
  'not-found': 'This address is no longer claimed. Claim it again.',
  'not-claimed': 'Claim an address first.',
  'redis-unavailable': 'Saving is paused on the server right now.',
  'wallet-cannot-sign': 'Connect a wallet that can sign messages first.',
  'mirror-write-failed': 'The address is yours, but the page did not save. Press Republish.',
  'redis-error': 'The server could not save right now. Try again.',
  'invalid-wallet': 'That wallet address is not valid.',
  'already-deployed': 'This coin is already live. It cannot be deployed twice.',
  'invalid-mirror': 'This kit has something that can’t be published, like HTML tags. Take it out and try again.',
  'mirror-too-large': 'This kit is too large to publish. Shorten the text and try again.',
  'rpc-error': 'The Solana network did not answer. Try again.',
  'deploy-pending': 'Your last deploy may still land. Try again in a minute.',
  'not-enough-sol': 'This wallet doesn’t have enough SOL for the launch. Nothing was charged. Add some, or pick a smaller dev-buy.',
  'would-fail': 'A test run of this launch failed, so it was stopped. Nothing was charged. Try again in a minute.',
  'launch-expired': 'That took too long, so nothing was sent or charged. Try again in a minute.',
  'wallet-changed-tx': 'Your wallet changed the transaction, so it was not sent. Nothing was charged. Try another wallet.',
  'wallet-not-signed': 'The wallet’s signature is missing, so nothing was sent or charged. Try again.',
  'bad-transaction': 'The wallet returned something we can’t read. Nothing was sent or charged. Try again.',
  busy: 'Another update is running. Try again in a few seconds.',
  'lock-lost': 'That took too long. Try again.',
  'too-many-tries': 'Too many tries from this network. Wait a few minutes and try again.',
  'address-not-shown':
    "The page doesn't show this coin's address yet. Wait a minute and press Republish. If it still doesn't, check the coin on pump.fun and write to @solborn_xyz.",
  'sdk-failed': 'The pump.fun transaction could not be built. Nothing was charged. Try again.',
  'ticker-missing': 'The published page has no ticker. Press Republish first, then deploy.',
  'name-missing': 'The published page has no name. Press Republish first, then deploy.',
  'mirror-not-found': 'The published page was not found. Press Republish first, then deploy.',
  'dev-buy-too-large': 'The dev-buy can be at most 5 SOL.',
  'invalid-pubkey': 'That wallet address is not valid. Reconnect the wallet and try again.',
  'image-unavailable': 'Drawing is switched off on the server right now.',
  'image-failed': 'The picture did not come out. Try again.',
  'image-refused': 'This picture would break the content rules. Change the name or the story and try again.',
  'upload-refused': 'This picture breaks the content rules (nudity, gore or hate symbols). Pick another one.',
  'image-too-large': 'That picture is too big. Try a smaller file.',
  'image-not-jpeg': 'Couldn’t read that file as a picture. Try a PNG or JPG.',
  'image-daily-cap': 'Pictures are used up for today, uploads too. They come back at midnight UTC.',
  'address-mismatch':
    'The page was saved, but the server has a different contract address than this kit. Check the coin on pump.fun before doing anything else.',
}

export function kitErrorMessage(error: string, retryInMs?: number): string {
  if (error === 'rate-limited') {
    const minutes = Math.max(1, Math.ceil((retryInMs ?? 0) / 60_000))
    return `You have used this hour's 10 generations. Try again in ${minutes} min.`
  }
  if (error === 'busy' && retryInMs !== undefined) {
    return `Another update is running. Try again in ${Math.max(1, Math.ceil(retryInMs / 1000))} s.`
  }
  if (error === 'deploy-pending' && retryInMs !== undefined) {
    const seconds = Math.max(1, Math.ceil(retryInMs / 1000))
    return `Your last deploy may still land. Try again in ${seconds} s.`
  }
  return MESSAGES[error] ?? `Something went wrong (${error}). Try again.`
}
