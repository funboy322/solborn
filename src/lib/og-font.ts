/**
 * Inter Tight for next/og images. next/og ships only a regular-weight font, so
 * heavy tickers render thin without this. Fetched from Google Fonts once per
 * Worker instance, cut to a fixed Latin character set (no card text is sent).
 * If Google is slow or unreachable the image uses next/og's default font.
 */

type Weight = 400 | 700 | 900
export interface OgFont {
  name: string
  data: ArrayBuffer
  weight: Weight
  style: 'normal'
}

const FAMILY = 'Inter Tight'
const WEIGHTS: Weight[] = [400, 700, 900]
/** Printable ASCII plus the few typographic marks the cards use. */
const CHARSET =
  Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '·—–’“”…×'
/** Longest an image waits for fonts before drawing with the default font. */
const DEADLINE_MS = 1500

/** The font file URL from a Google Fonts css2 response, if it is TTF or OTF. */
export function fontUrlFromCss(css: string): string | null {
  const m = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:opentype|truetype)'\)/)
  return m ? m[1].replace(/^['"]|['"]$/g, '') : null
}

async function loadWeight(weight: Weight): Promise<OgFont> {
  const family = `${FAMILY.replace(/ /g, '+')}:wght@${weight}`
  const cssUrl = `https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(CHARSET)}`
  const cssRes = await fetch(cssUrl, { signal: AbortSignal.timeout(5000) })
  const url = cssRes.ok ? fontUrlFromCss(await cssRes.text()) : null
  if (!url) throw new Error('font-css')
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error('font-file')
  return { name: FAMILY, data: await res.arrayBuffer(), weight, style: 'normal' }
}

// One load per Worker instance. A failed load is forgotten so a later image retries.
let pending: Promise<OgFont[]> | null = null

function loadAll(): Promise<OgFont[]> {
  if (!pending) {
    pending = Promise.all(WEIGHTS.map(loadWeight)).catch((e) => {
      pending = null
      throw e
    })
  }
  return pending
}

/**
 * Fonts for ImageResponse's `fonts` option, or undefined to use next/og's
 * default. Never an empty array: next/og treats [] as "no fonts" and throws.
 */
export async function ogFonts(deadlineMs = DEADLINE_MS): Promise<OgFont[] | undefined> {
  const timeout = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), deadlineMs))
  const fonts = await Promise.race([loadAll().catch(() => undefined), timeout])
  return fonts && fonts.length > 0 ? fonts : undefined
}

/** Use as the root element's fontFamily so Inter Tight wins when it loaded. */
export const OG_FONT_FAMILY = `'${FAMILY}', sans-serif`
