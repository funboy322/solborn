// The Worker entry: OpenNext's handler for every request, plus a cron that
// keeps the race game moving (builds rounds, settles finished races).
// wrangler.jsonc points "main" here and sets the schedule. Wrangler bundles
// this file after `opennextjs-cloudflare build`; tsconfig leaves it out because
// .open-next/ doesn't exist before that build.

import { default as handler } from './.open-next/worker.js'

const worker = {
  fetch: handler.fetch,

  async scheduled(_event: unknown, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }) {
    const req = new Request('https://solborn.xyz/api/race/tick', { method: 'POST' })
    ctx.waitUntil(
      handler.fetch(req, env, ctx).then(async (res: Response) => {
        if (!res.ok) console.error('[race] cron tick', res.status, await res.text())
      }),
    )
  },
}

export default worker

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from './.open-next/worker.js'
