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

/**
 * Sent with every response. No other site may frame SolBorn (so a page
 * cannot be overlaid to trick a click on Deploy), files are never sniffed
 * into another type, and no full URL leaks to other sites. Pages get their
 * Content-Security-Policy from the middleware (src/lib/csp.ts).
 */
const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  async redirects() {
    return RETIRED_ROUTES.map((source) => ({ source, destination: '/', permanent: true }))
  },
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      // Answers of the API are data: nothing in them may run or load.
      { source: '/api/:path*', headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" }] },
    ]
  },
}

export default nextConfig

// Lets `next dev` see local Cloudflare bindings. Production runs as a
// Cloudflare Worker built by OpenNext (`npm run preview` / `npm run deploy`).
initOpenNextCloudflareForDev()
