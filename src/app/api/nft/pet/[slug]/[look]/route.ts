/** /api/nft/pet/<slug>/<look>.png: one look of a coin's pet. The same address always gives the same picture. */

import { isHouseSlug } from '@/lib/house-coin'
import { gridPng } from '@/lib/png'
import { parseLookFile, petNftGrid } from '@/lib/pet/pet-nft-art'
import { validateSubdomain } from '@/lib/redis'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ slug: string; look: string }>
}

export async function GET(_req: Request, { params }: Props) {
  const { slug, look } = await params
  const parsed = parseLookFile(look)
  if (!parsed || (!isHouseSlug(slug) && validateSubdomain(slug))) return new Response('Not found', { status: 404 })
  return new Response(new Uint8Array(gridPng(petNftGrid(slug, parsed), 32)), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
