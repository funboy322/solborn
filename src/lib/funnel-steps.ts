/** Steps of the launch funnel, in order. 'brought' stands apart: a coin launched elsewhere got its page. Client-safe. */
export const FUNNEL_STEPS = ['visit', 'kit', 'kitfail', 'share', 'wallet', 'open', 'page', 'sign', 'launched', 'brought'] as const
export type FunnelStep = (typeof FUNNEL_STEPS)[number]

/** Steps only the browser can see. The rest are counted by the server routes that do the work. */
export const BROWSER_STEPS = ['visit', 'share', 'wallet', 'open'] as const
export type BrowserStep = (typeof BROWSER_STEPS)[number]

export function isBrowserStep(x: unknown): x is BrowserStep {
  return typeof x === 'string' && (BROWSER_STEPS as readonly string[]).includes(x)
}
