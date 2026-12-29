/**
 * The Content-Security-Policy of every page. The point is script-src: a
 * script runs only if it is one of our files or carries this request's nonce,
 * so a tag that slips into a page as text from a stranger does nothing.
 *
 * middleware.ts makes the nonce and sends the policy; Next reads the nonce
 * from the request's header and puts it on its own scripts, which it can only
 * do on pages rendered per request (see app/layout.tsx).
 *
 * Connections and pictures stay open to any https host: wallets, RPCs and
 * coin pictures come from too many places to list, and neither runs code.
 */

export const NONCE_HEADER = 'x-nonce'

export function newNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
}

export function contentSecurityPolicy(nonce: string, dev = process.env.NODE_ENV === 'development'): string {
  const rules: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Turnstile is the bot check in Privy's email sign-in. React needs eval in development only.
    'script-src': ["'self'", `'nonce-${nonce}'`, 'https://challenges.cloudflare.com', ...(dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'https:', 'data:', 'blob:'],
    'media-src': ["'self'", 'blob:', 'data:'],
    'font-src': ["'self'", 'data:', 'https://fonts.reown.com'],
    // Mobile Wallet Adapter talks to the wallet app over a socket on the phone itself.
    'connect-src': ["'self'", 'https:', 'wss:', 'ws://localhost:*', 'ws://127.0.0.1:*', 'data:', 'blob:', ...(dev ? ['http://localhost:*', 'http://127.0.0.1:*'] : [])],
    'frame-src': [
      'https://auth.privy.io',
      'https://challenges.cloudflare.com',
      'https://verify.walletconnect.com',
      'https://verify.walletconnect.org',
      'https://connect.solflare.com',
      'https://dexscreener.com',
      // Opens the wallet app on Android.
      'solana-wallet:',
    ],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  }
  return Object.entries(rules)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ')
}
