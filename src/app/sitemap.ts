import type { MetadataRoute } from 'next'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://solborn.xyz'

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date()
  const routes = [
    { path: '/', priority: 1.0, changeFrequency: 'weekly' as const },
    { path: '/discover', priority: 0.8, changeFrequency: 'daily' as const },
    { path: '/check', priority: 0.9, changeFrequency: 'daily' as const },
    { path: '/bring', priority: 0.8, changeFrequency: 'weekly' as const },
    { path: '/run', priority: 0.7, changeFrequency: 'daily' as const },
    { path: '/race', priority: 0.7, changeFrequency: 'daily' as const },
    { path: '/village', priority: 0.7, changeFrequency: 'daily' as const },
    { path: '/village/bear', priority: 0.6, changeFrequency: 'daily' as const },
    { path: '/pet', priority: 0.6, changeFrequency: 'weekly' as const },
    { path: '/hats', priority: 0.6, changeFrequency: 'weekly' as const },
    { path: '/about', priority: 0.6, changeFrequency: 'weekly' as const },
    { path: '/privacy', priority: 0.3, changeFrequency: 'yearly' as const },
  ]

  return routes.map((r) => ({
    url: `${SITE_URL}${r.path}`,
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }))
}
