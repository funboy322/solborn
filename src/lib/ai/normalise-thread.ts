import type { LaunchTweetThread } from '@/lib/types'

export function normaliseThread(input: unknown): LaunchTweetThread | null {
  if (!input || typeof input !== 'object') return null
  const obj = input as Record<string, unknown>

  const tweetsRaw = Array.isArray(obj.tweets) ? obj.tweets : []
  const tweets = tweetsRaw
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => {
      // Hard-trim to 280 chars in case the model overshoots.
      const trimmed = t.trim().replace(/\s+/g, ' ')
      return trimmed.length > 280 ? trimmed.slice(0, 277) + '...' : trimmed
    })

  if (tweets.length === 0) return null

  // Pad to 7 if model gave fewer — duplicates last tweet to keep render stable.
  while (tweets.length < 7) tweets.push(tweets[tweets.length - 1])
  // Cap to 7 if model gave more.
  const tweetsOut = tweets.slice(0, 7)

  const hashtagsRaw = Array.isArray(obj.hashtags) ? obj.hashtags : []
  const hashtags = hashtagsRaw
    .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
    .map((h) => h.trim().replace(/^#/, '').toLowerCase())
    .slice(0, 3)

  return { tweets: tweetsOut, hashtags, generatedAt: Date.now() }
}
