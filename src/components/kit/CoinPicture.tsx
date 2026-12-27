'use client'

import { useEffect, useRef, useState } from 'react'
import { drawCoinPicture, kitErrorMessage, uploadCoinPicture } from '@/lib/kit-api'
import { useKitStore } from '@/lib/kit-store'
import { IMAGE_LIMIT_PER_HOUR, UPLOAD_MAX_BYTES, UPLOAD_SIDE, coinImagePath } from '@/lib/coin-image'
import type { Kit } from '@/lib/kit'
import { KitPreview } from './KitPreview'
import { Section } from './Section'
import { accentButton, outlineButton } from './styles'

/** Files above this are refused before they are decoded. */
const MAX_FILE_BYTES = 15 * 1024 * 1024

/**
 * The file cropped to its centre square and re-encoded as JPEG, at most
 * UPLOAD_SIDE px. Re-encoding drops EXIF data such as where a photo was taken.
 * Null when the browser can't read it as a picture.
 */
async function squareJpeg(file: File): Promise<Blob | null> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return null
  }
  const side = Math.min(bitmap.width, bitmap.height)
  const out = Math.min(side, UPLOAD_SIDE)
  const canvas = document.createElement('canvas')
  canvas.width = out
  canvas.height = out
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, out, out)
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out)
  bitmap.close()
  for (const quality of [0.9, 0.8, 0.65]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality))
    if (blob && blob.size <= UPLOAD_MAX_BYTES) return blob
  }
  return null
}

/** sessionStorage flag: the first picture for this kit was already requested. */
const autoKey = (id: string) => `solborn-drawn-${id}`

export function CoinPicture({ kit }: { kit: Kit }) {
  const editKit = useKitStore((s) => s.editKit)
  const live = Boolean(kit.contractAddress)
  const [busy, setBusy] = useState(false)
  const [busyText, setBusyText] = useState('Drawing')
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  // Pictures drawn in this visit, newest first, so a creator can go back to one.
  const [drawn, setDrawn] = useState<string[]>(kit.imageId ? [kit.imageId] : [])
  const started = useRef(false)

  function choose(imageId: string) {
    setDrawn((d) => [imageId, ...d.filter((id) => id !== imageId)].slice(0, 6))
    editKit(kit.id, { imageId })
  }

  async function upload(file: File) {
    setError(null)
    if (!file.type.startsWith('image/')) return setError('That file isn’t a picture. Try a PNG or JPG.')
    if (file.size > MAX_FILE_BYTES) return setError('That picture is too big. Try one under 15 MB.')
    setBusyText('Checking')
    setBusy(true)
    const jpeg = await squareJpeg(file)
    if (!jpeg) {
      setBusy(false)
      return setError('Couldn’t read that file as a picture. Try a PNG or JPG.')
    }
    const res = await uploadCoinPicture(jpeg)
    setBusy(false)
    if (!res.ok) {
      setError(
        res.error === 'rate-limited'
          ? `That’s a lot of uploads for one hour. Try again in ${Math.max(1, Math.ceil((res.retryInMs ?? 0) / 60_000))} min.`
          : kitErrorMessage(res.error, res.retryInMs),
      )
      return
    }
    choose(res.value.imageId)
  }

  async function draw() {
    setBusyText('Drawing')
    setBusy(true)
    setError(null)
    const res = await drawCoinPicture(kit.brief, kit.idea)
    setBusy(false)
    if (!res.ok) {
      setError(
        res.error === 'rate-limited'
          ? `You have drawn ${IMAGE_LIMIT_PER_HOUR} pictures this hour. Try again in ${Math.max(1, Math.ceil((res.retryInMs ?? 0) / 60_000))} min.`
          : kitErrorMessage(res.error, res.retryInMs),
      )
      return
    }
    choose(res.value.imageId)
  }

  // A new kit gets its first picture without a click, once per browser tab.
  useEffect(() => {
    // Only fresh drafts: a claimed kit would turn stale and need a Republish.
    if (started.current || live || kit.imageId || kit.subdomain) return
    started.current = true
    try {
      if (sessionStorage.getItem(autoKey(kit.id))) return
      sessionStorage.setItem(autoKey(kit.id), '1')
    } catch {
      return
    }
    void draw()
    // Runs once per kit page; draw() reads the kit at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit.id])

  const current = kit.imageId
  return (
    <Section title="(Your coin's page)">
      <KitPreview
        kit={kit}
        picture={
          <div
            className="relative flex aspect-square w-full items-center justify-center overflow-hidden bg-[#F2F2F2]"
            aria-busy={busy}
          >
            {current ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={coinImagePath(current)}
                alt={`Picture for $${kit.brief.ticker}`}
                className={`h-full w-full object-cover transition-opacity duration-300 ${busy ? 'opacity-40' : ''}`}
              />
            ) : (
              !busy && <span className="px-6 text-center text-sm text-[#555555]">No picture yet</span>
            )}
            {busy && (
              <span className="absolute bottom-0 left-0 bg-[#0A0A0A] px-3 py-1.5 text-sm font-bold text-white">
                {busyText === 'Checking' ? 'Checking your picture…' : `Drawing $${kit.brief.ticker}…`}
              </span>
            )}
          </div>
        }
      />
      <div className="flex flex-col gap-3">
        <p className="m-0 max-w-[560px] text-sm leading-snug text-[#3A3A3A]">
          {live
            ? 'The picture is locked: it launched with your coin.'
            : 'pump.fun shows the same picture. Draw until one feels right, or upload your own.'}
        </p>
        {!live && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={current ? outlineButton : accentButton}
              disabled={busy}
              onClick={() => void draw()}
            >
              {busy && busyText === 'Drawing' ? 'Drawing…' : current ? 'Draw another' : 'Draw it'}
            </button>
            <button type="button" className={outlineButton} disabled={busy} onClick={() => fileInput.current?.click()}>
              {busy && busyText === 'Checking' ? 'Checking…' : 'Upload your own'}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void upload(file)
              }}
            />
          </div>
        )}
        {/* Beside the buttons that cause it, not at the top of the section. */}
        {error && (
          <p role="alert" className="m-0 text-sm font-bold text-[#B42318]">
            {error}
          </p>
        )}
      </div>
      {drawn.length > 1 && !live && (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-sm text-[#555555]">Earlier pictures</p>
          <ul className="flex flex-wrap gap-2">
            {drawn.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  aria-label={id === current ? 'Picture in use' : 'Use this picture'}
                  aria-pressed={id === current}
                  disabled={busy}
                  onClick={() => editKit(kit.id, { imageId: id })}
                  className={`block h-16 w-16 overflow-hidden outline-offset-2 ${
                    id === current ? 'outline outline-[1.5px] outline-[#6B2FD9]' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={coinImagePath(id)} alt="" className="h-full w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  )
}
