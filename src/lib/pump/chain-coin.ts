/** Server reads for "Bring your coin": what a mint is called, and its picture. */

import { chainCoin, pumpPictureUrl, type ChainCoin } from '@/lib/bring'
import { UPLOAD_MAX_BYTES, imageMime } from '@/lib/coin-image'
import { RPC_TIMEOUT_MS, heliusRpcUrl } from './server-rpc'

/** The coin's name, ticker and description. Null when it has none; throws when Helius does not answer. */
export async function readChainCoin(mint: string): Promise<ChainCoin | null> {
  const url = heliusRpcUrl()
  if (!url) throw new Error('no-helius-url')
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'bring', method: 'getAsset', params: { id: mint } }),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = (await res.json()) as { result?: { content?: { metadata?: Record<string, unknown> } } }
  return chainCoin(body.result?.content?.metadata)
}

/** The coin's picture as pump.fun shows it. Throws unless it is a JPEG, PNG or WebP of a size we keep. */
export async function readPumpPicture(mint: string): Promise<Uint8Array> {
  const res = await fetch(pumpPictureUrl(mint), { signal: AbortSignal.timeout(8_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  if (Number(res.headers.get('content-length') ?? 0) > UPLOAD_MAX_BYTES) throw new Error('too-large')
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > UPLOAD_MAX_BYTES) throw new Error('too-large')
  if (!imageMime(bytes)) throw new Error('unknown-type')
  return bytes
}
