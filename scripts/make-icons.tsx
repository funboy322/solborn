/**
 * Draws the SolBorn icon (purple square, white heavy "S", black bar) and writes
 * every icon file the site uses. Rerun after changing the design:
 *
 *   npx tsx scripts/make-icons.tsx
 *
 * Needs network once to fetch Inter Tight 900 from Google Fonts.
 */
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { ImageResponse } from 'next/og'
import { fontUrlFromCss } from '../src/lib/og-font'

async function interTight900(): Promise<ArrayBuffer> {
  const css = await fetch('https://fonts.googleapis.com/css2?family=Inter+Tight:wght@900&text=S').then((r) => r.text())
  const url = fontUrlFromCss(css)
  if (!url) throw new Error('Could not read the font URL from Google Fonts')
  return fetch(url).then((r) => r.arrayBuffer())
}

async function main() {
  const font = await interTight900()
  const size = 600
  const image = new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#6B2FD9',
          color: '#FFFFFF',
          fontFamily: 'Inter Tight',
        }}
      >
        <div style={{ display: 'flex', fontSize: 470, fontWeight: 900, lineHeight: 0.8, marginTop: -40 }}>S</div>
        <div style={{ display: 'flex', width: 300, height: 52, marginTop: 44, background: '#0A0A0A' }} />
      </div>
    ),
    { width: size, height: size, fonts: [{ name: 'Inter Tight', data: font, weight: 900, style: 'normal' }] },
  )
  const png = Buffer.from(await image.arrayBuffer())
  for (const path of ['public/logo.png', 'src/app/icon.png', 'src/app/apple-icon.png']) writeFileSync(path, png)
  // A real multi-size .ico for browsers that ask for /favicon.ico directly.
  execFileSync('python3', [
    '-c',
    "from PIL import Image; Image.open('public/logo.png').save('public/favicon.ico', sizes=[(16,16),(32,32),(48,48),(64,64)])",
  ])
  console.log('Wrote public/logo.png, src/app/icon.png, src/app/apple-icon.png, public/favicon.ico')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
