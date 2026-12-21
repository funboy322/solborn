import type { NextConfig } from 'next'
import path from 'path'
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare'

/** Routes of the old app (agent, arena, staking, rewards, demo). They now lead home. */
const RETIRED_ROUTES = [
  '/forge',
  '/forge/:path*',
  '/products',
  '/products/:path*',
  '/demo',
  '/rewards',
  '/staking',
]

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  async redirects() {
    return RETIRED_ROUTES.map((source) => ({ source, destination: '/', permanent: true }))
  },
}

export default nextConfig

// Lets `next dev` see local Cloudflare bindings. Production runs as a
// Cloudflare Worker built by OpenNext (`npm run preview` / `npm run deploy`).
initOpenNextCloudflareForDev()
