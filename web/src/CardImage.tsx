import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { useApp } from './shared'

export function CardImage({ read }: { read: (code: string) => void }) {
  const { t, toast } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  async function scan(file: File) {
    setBusy(true)
    try {
      const { default: decode } = await import('jsqr')
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
      const w = (canvas.width = Math.max(1, Math.round(bitmap.width * ratio)))
      const h = (canvas.height = Math.max(1, Math.round(bitmap.height * ratio)))
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0, w, h)
      bitmap.close()
      const found = decode(ctx.getImageData(0, 0, w, h).data, w, h)
      if (!found) throw Error()
      read(found.data)
    } catch {
      toast(t('Choose a clear picture of one QR card.', 'اختار صورة واضحة لبطاقة واحدة.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        ref={input}
        accept="image/png,image/jpeg,image/webp"
        aria-label={t('Card image', 'صورة البطاقة')}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void scan(file)
        }}
      />
      <button type="button" className="link" disabled={busy} onClick={() => input.current?.click()}>
        <ImagePlus />
        {t('Read QR from a photo', 'اقرأ رمز من صورة')}
      </button>
    </>
  )
}
