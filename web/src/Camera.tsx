import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CameraOff, ScanLine, X } from 'lucide-react'
import { useApp } from './shared'

// Decode a reduced frame locally. Keep the annotation pinned to the printed code.
export function Camera({
  onRead,
  close,
  anchored,
  children,
}: {
  onRead: (code: string) => void
  close: () => void
  anchored: string | null
  children?: ReactNode
}) {
  const { t } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const handle = useRef(onRead)
  handle.current = onRead
  const target = useRef(anchored)
  target.current = anchored
  const [status, setStatus] = useState<'starting' | 'denied' | 'ready'>('starting')
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    let cancelled = false,
      stream: MediaStream | undefined,
      timer = 0
    const videoEl = video.current!
    function stop() {
      stream?.getTracks().forEach((track) => track.stop())
    }
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) throw new Error()
        const decoder = import('jsqr')
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        })
        if (cancelled) {
          stop()
          return
        }
        videoEl.srcObject = stream
        await videoEl.play()
        const { default: decode } = await decoder
        if (cancelled) return
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        const scale = Math.min(1, 720 / Math.max(videoEl.videoWidth, videoEl.videoHeight))
        const w = (canvas.width = Math.round(videoEl.videoWidth * scale))
        const h = (canvas.height = Math.round(videoEl.videoHeight * scale))
        setStatus('ready')
        let last = '',
          lastSeen = 0
        timer = window.setInterval(() => {
          if (document.hidden || videoEl.readyState < 2) return
          ctx.drawImage(videoEl, 0, 0, w, h)
          const qr = decode(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })
          if (qr) {
            if (!target.current && (last !== qr.data || Date.now() - lastSeen > 2000))
              handle.current(qr.data)
            if (!target.current || qr.data === target.current) {
              const { topLeftCorner: a, bottomRightCorner: b } = qr.location
              const vw = videoEl.clientWidth,
                vh = videoEl.clientHeight,
                zoom = Math.max(vw / w, vh / h)
              setPin({
                x: vw / 2 + ((a.x + b.x - w) / 2) * zoom,
                y: vh / 2 + ((a.y + b.y - h) / 2) * zoom,
              })
            }
            last = qr.data
            lastSeen = Date.now()
          } else if (Date.now() - lastSeen > 500) setPin(null)
        }, 190)
        stream.getVideoTracks()[0].onended = () => {
          if (!cancelled) setStatus('denied')
        }
      } catch {
        stop()
        if (!cancelled) setStatus('denied')
      }
    }
    start()
    return () => {
      cancelled = true
      clearInterval(timer)
      stop()
      videoEl.srcObject = null
    }
  }, [])
  return (
    <div className="lens">
      <video
        ref={video}
        playsInline
        muted
        autoPlay
        aria-label={t('Live marker camera', 'كاميرا الرموز')}
      />
      <button className="round close" aria-label={t('Close camera', 'إغلاق الكاميرا')} onClick={close}>
        <X />
      </button>
      {status === 'denied' ? (
        <div className="lens-error">
          <CameraOff />
          <b>{t('Camera unavailable', 'الكاميرا غير متاحة')}</b>
          <p>
            {t(
              'Use HTTPS or localhost and allow camera access, or explore without the camera.',
              'اسمح للكاميرا باستخدام اتصال آمن أو استكشف بدونها.',
            )}
          </p>
          <button className="btn ghost" onClick={close}>
            {t('Close camera', 'إغلاق الكاميرا')}
          </button>
        </div>
      ) : (
        <>
          {!anchored ? (
            <div className="reticle">
              <ScanLine />
              <span>
                {status === 'starting'
                  ? t('Opening camera…', 'جارٍ تشغيل الكاميرا…')
                  : t('Center a GEM Quest QR code', 'وجّه الكاميرا لرمز المغامرة')}
              </span>
            </div>
          ) : (
            pin && <span className="pin" style={{ left: pin.x, top: pin.y }} />
          )}
          {children}
        </>
      )}
    </div>
  )
}
