/**
 * Steps of the launch funnel, in order. Three stand apart: 'brought' is a coin launched elsewhere that got its page,
 * 'checkpage' an open of /check or a coin's page there, 'checked' a dev report shown. Client-safe.
 */
export const FUNNEL_STEPS = ['visit', 'kit', 'kitfail', 'share', 'wallet', 'open', 'page', 'sign', 'launched', 'brought', 'checkpage', 'checked'] as const
export type FunnelStep = (typeof FUNNEL_STEPS)[number]

/** Steps only the browser can see. The rest are counted by the server routes that do the work. */
export const BROWSER_STEPS = ['visit', 'share', 'wallet', 'open', 'checkpage'] as const
export type BrowserStep = (typeof BROWSER_STEPS)[number]

export function isBrowserStep(x: unknown): x is BrowserStep {
  return typeof x === 'string' && (BROWSER_STEPS as readonly string[]).includes(x)
}
