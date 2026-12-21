import type { NextConfig } from 'next'
import path from 'path'
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare'

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
}

export default nextConfig

// Lets `next dev` see local Cloudflare bindings. Production runs as a
// Cloudflare Worker built by OpenNext (`npm run preview` / `npm run deploy`).
initOpenNextCloudflareForDev()
