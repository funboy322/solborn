/**
 * Inter Tight for next/og images. next/og ships only a regular-weight font, so
 * heavy tickers render thin without this. Fetched from Google Fonts, cut down to
 * the characters on the card; any failure falls back to the default font.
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

/** The font file URL from a Google Fonts css2 response, if it is TTF or OTF. */
export function fontUrlFromCss(css: string): string | null {
  const m = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:opentype|truetype)'\)/)
  return m ? m[1].replace(/^['"]|['"]$/g, '') : null
}

async function loadWeight(weight: Weight, text: string): Promise<OgFont | null> {
  const family = `${FAMILY.replace(/ /g, '+')}:wght@${weight}`
  const cssUrl = `https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(text)}`
  const css = await fetch(cssUrl, { signal: AbortSignal.timeout(3000) }).then((r) => (r.ok ? r.text() : ''))
  const url = fontUrlFromCss(css)
  if (!url) return null
  const res = await fetch(url, { signal: AbortSignal.timeout(3000) })
  if (!res.ok) return null
  return { name: FAMILY, data: await res.arrayBuffer(), weight, style: 'normal' }
}

/** Fonts for ImageResponse's `fonts` option; empty when Google Fonts can't be reached. */
export async function ogFonts(text: string): Promise<OgFont[]> {
  const loaded = await Promise.all(WEIGHTS.map((w) => loadWeight(w, text).catch(() => null)))
  return loaded.filter((f): f is OgFont => f !== null)
}

/** Use as the root element's fontFamily so Inter Tight wins when it loaded. */
export const OG_FONT_FAMILY = `'${FAMILY}', sans-serif`
