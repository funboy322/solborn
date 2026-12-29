/**
 * /api/coin-image/<id> — a coin picture. Pictures never change once
 * drawn (a new drawing gets a new id), so browsers may keep them for a year.
 */

import { imageMime, isImageId } from '@/lib/coin-image'
import { imageBackend, loadCoinImage } from '@/lib/coin-image-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ id: string }>
}

export async function GET(_req: Request, { params }: Props) {
  const { id } = await params
  if (!isImageId(id)) return new Response('Not found', { status: 404 })
  const backend = await imageBackend()
  if (!backend) return new Response('Unavailable', { status: 503 })
  const bytes = await loadCoinImage(backend, id).catch(() => null)
  if (!bytes) return new Response('Not found', { status: 404 })
  return new Response(bytes, {
    headers: {
      'Content-Type': imageMime(new Uint8Array(bytes)) ?? 'image/jpeg',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
