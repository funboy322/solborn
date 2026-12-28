'use client'

/**
 * Show the coin to friends without a wallet and before any launch. The card is
 * drawn in this browser from the kit; nothing is uploaded. Until the coin is
 * live the card says so, so nobody goes looking for something to buy.
 */

import { useEffect, useState, useSyncExternalStore } from 'react'
import { coinImagePath } from '@/lib/coin-image'
import { countOnce } from '@/lib/funnel-client'
import type { Kit } from '@/lib/kit'
import { coinPageUrl } from '@/lib/kit'
import { sharePost, wrapLines } from '@/lib/kit-share'
import { outlineButton, solidButton } from './styles'

const W = 1200
const H = 675
const PAD = 56

async function drawCard(kit: Kit, imageId: string): Promise<Blob | null> {
  const img = new Image()
  img.src = coinImagePath(imageId)
  await img.decode()
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const family = getComputedStyle(document.body).fontFamily
  const x = H + PAD
  const width = W - x - PAD
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, W, H)
  ctx.drawImage(img, 0, 0, H, H)
  ctx.textBaseline = 'alphabetic'

  const measure = (s: string) => ctx.measureText(s).width
  const ticker = `$${kit.brief.ticker}`
  let size = 120
  ctx.letterSpacing = '-0.045em'
  do ctx.font = `900 ${size}px ${family}`
  while (measure(ticker) > width && (size -= 4) > 24)
  ctx.fillStyle = '#0A0A0A'
  ctx.fillText(ticker, x - size * 0.03, PAD + 44 + size)
  const tickerBase = PAD + 44 + size

  ctx.letterSpacing = '0px'
  ctx.font = `400 24px ${family}`
  ctx.fillStyle = '#555555'
  ctx.fillText(wrapLines(`(${kit.brief.name})`, width, 1, measure)[0] ?? '', x, PAD + 22)

  ctx.font = `500 32px ${family}`
  ctx.fillStyle = '#0A0A0A'
  wrapLines(kit.brief.tagline, width, 5, measure).forEach((l, i) => ctx.fillText(l, x, tickerBase + 62 + i * 42))

  ctx.fillStyle = '#6B2FD9'
  ctx.fillRect(H, H - 108, W - H, 108)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 30px ${family}`
  ctx.fillText('Made on solborn.xyz', x, H - 58)
  ctx.font = `400 22px ${family}`
  ctx.fillText(kit.contractAddress ? 'Live on pump.fun' : 'Just an idea, not launched yet', x, H - 26)

  return new Promise((r) => canvas.toBlob(r, 'image/png'))
}

const noop = () => () => {}
/** Phones hand the picture straight to X, Telegram and the rest. */
function canShareFiles() {
  if (!window.matchMedia('(pointer: coarse)').matches || !navigator.canShare) return false
  return navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] })
}

export function ShareCoin({ kit }: { kit: Kit }) {
  const phone = useSyncExternalStore(noop, canShareFiles, () => false)
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const { imageId } = kit
  const { ticker } = kit.brief

  // Drawn ahead of the click: browsers allow sharing and copying only right after one.
  useEffect(() => {
    if (!imageId || !ticker) return
    let url: string | null = null
    let gone = false
    const timer = setTimeout(async () => {
      const blob = await drawCard(kit, imageId).catch(() => null)
      if (gone || !blob) return
      url = URL.createObjectURL(blob)
      setCard({ blob, url })
    }, 400)
    return () => {
      gone = true
      clearTimeout(timer)
      setCard(null)
      if (url) URL.revokeObjectURL(url)
    }
  }, [kit, imageId, ticker])

  const live = Boolean(kit.contractAddress)
  const post = sharePost(kit.idea || kit.brief.tagline, ticker, live && kit.subdomain ? coinPageUrl(kit.subdomain) : 'solborn.xyz')
  const file = `${ticker.toLowerCase() || 'coin'}-solborn.png`

  async function share() {
    if (!card) return
    countOnce('share')
    try {
      await navigator.share({ files: [new File([card.blob], file, { type: 'image/png' })], text: post })
    } catch (e) {
      // Closing the share sheet is not an error.
      if (!(e instanceof Error && e.name === 'AbortError')) setNote('Sharing didn’t open. Save the picture instead.')
    }
  }

  async function postOnX() {
    if (!card) return
    countOnce('share')
    let copied = false
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': card.blob })])
      copied = true
    } catch {
      // Some browsers don't copy pictures: the note says to save it instead.
    }
    setNote(
      copied
        ? 'The picture is copied. Paste it into your post.'
        : 'Couldn’t copy the picture. Save it and add it to your post.',
    )
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(post)}`, '_blank', 'noopener')
  }

  return (
    <section className="mb-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-5 border-[1.5px] border-[#0A0A0A] p-[clamp(20px,3vw,28px)]">
      <div className="min-w-0 flex-[1_1_260px]">
        <h2 className="text-[clamp(20px,2vw,26px)] font-extrabold tracking-[-0.02em]">Show it to your friends</h2>
        <p className="m-0 mt-1.5 text-sm leading-snug text-[#3A3A3A]">
          {live ? 'A card with the picture and the ticker.' : 'No wallet needed. The card says it isn’t launched yet.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={solidButton}
          disabled={!card}
          onClick={() => void (phone ? share() : postOnX())}
        >
          {!card && imageId ? 'Making the card…' : phone ? 'Share' : 'Post on X'}
        </button>
        {card ? (
          <a href={card.url} download={file} onClick={() => countOnce('share')} className={`${outlineButton} no-underline`}>
            Save picture
          </a>
        ) : (
          <button type="button" className={outlineButton} disabled>
            Save picture
          </button>
        )}
      </div>
      <p role="status" aria-live="polite" className="m-0 basis-full text-sm font-bold empty:hidden">
        {note}
      </p>
    </section>
  )
}
