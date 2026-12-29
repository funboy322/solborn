/**
 * Light or dark. The device decides until the visitor presses the switch;
 * then a cookie does, so the choice also holds on coin pages, which live on
 * other subdomains. THEME_SCRIPT runs before the first paint.
 */

export type Theme = 'light' | 'dark'

const COOKIE = 'sb_theme'
const EVENT = 'sb-theme'
/** The page colours of globals.css, for the browser's own bars. */
const BARS: Record<Theme, string> = { light: '#ffffff', dark: '#15101f' }

/** Sets the theme on <html> and follows the device while nothing is chosen. */
export const THEME_SCRIPT = `(function(){var m=matchMedia('(prefers-color-scheme: dark)');function a(){var c=/(?:^|; )${COOKIE}=(light|dark)/.exec(document.cookie);var t=c?c[1]:m.matches?'dark':'light';document.documentElement.dataset.theme=t;document.querySelectorAll('meta[name="theme-color"]').forEach(function(e){e.content=t==='dark'?'${BARS.dark}':'${BARS.light}'});dispatchEvent(new Event('${EVENT}'))}a();m.addEventListener('change',a);addEventListener('${EVENT}-set',a)})()`

export const currentTheme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

export function onThemeChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}

/** The Domain part of the cookie: every solborn.xyz host shares it, others keep it to themselves. */
export const cookieDomain = (host: string) => (host === 'solborn.xyz' || host.endsWith('.solborn.xyz') ? '; Domain=.solborn.xyz; Secure' : '')

export function setTheme(theme: Theme) {
  document.cookie = `${COOKIE}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${cookieDomain(location.hostname)}`
  const apply = () => void window.dispatchEvent(new Event(`${EVENT}-set`))
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) apply()
  else document.startViewTransition(apply)
}
