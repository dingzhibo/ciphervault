import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { AlertTriangle, Camera, ImageUp, QrCode, X } from 'lucide-react'
import { parseTotpInput, type ParsedTotpConfig } from '../lib/totp'

export interface ScannedTotpResult {
  raw: string
  parsed: ParsedTotpConfig
}

interface QrScannerModalProps {
  onClose: () => void
  onDetected: (result: ScannedTotpResult) => void
}

const SCAN_INTERVAL_MS = 140
const MAX_VIDEO_CANVAS_WIDTH = 640
const MAX_IMAGE_CANVAS_WIDTH = 1280

export function QrScannerModal({ onClose, onDetected }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastScanTimeRef = useRef<number>(0)
  const handledRef = useRef<boolean>(false)

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'unavailable'>('starting')
  const [statusMessage, setStatusMessage] = useState<string>('正在启动后置摄像头...')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const stopCamera = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
  }

  const handleDecodedPayload = (rawText: string, source: 'camera' | 'image') => {
    const trimmed = rawText.trim()
    if (!trimmed) return

    try {
      const parsed = parseTotpInput(trimmed)
      handledRef.current = true
      stopCamera()
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(40)
      }
      onDetected({ raw: trimmed, parsed })
    } catch {
      setErrorMessage(
        source === 'camera'
          ? '已识别到二维码，但不是有效的 2FA（otpauth://totp）密钥，请对准两步验证二维码'
          : '图片中的二维码不是有效的 2FA（otpauth://totp）密钥，请确认选择的是身份验证器二维码',
      )
    }
  }

  useEffect(() => {
    let active = true

    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (active) {
          setCameraState('unavailable')
          setStatusMessage('当前浏览器暂不支持调用摄像头，可直接从相册选择二维码截图识别')
        }
        return
      }

      let stream: MediaStream | null = null
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        } catch (err) {
          if (active) {
            setCameraState('unavailable')
            const denied =
              err instanceof DOMException &&
              (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
            setStatusMessage(
              denied
                ? '未授予摄像头权限，你可以允许相机权限后重试，或直接从相册选图识别二维码'
                : '未检测到可用摄像头，可直接点击下方按钮从相册选择二维码图片识别',
            )
          }
          return
        }
      }

      if (!active) {
        for (const track of stream.getTracks()) track.stop()
        return
      }

      streamRef.current = stream
      const video = videoRef.current
      if (!video) return

      video.srcObject = stream
      video.setAttribute('playsinline', 'true')
      try {
        await video.play()
      } catch {
        // 某些 WebView 自动播放策略由 muted + playsinline 兜底
      }

      setCameraState('active')
      setStatusMessage('将手机后置摄像头对准 2FA 二维码，识别后自动填入')

      const scanLoop = (now: number) => {
        if (!active || handledRef.current) return
        rafRef.current = window.requestAnimationFrame(scanLoop)

        if (now - lastScanTimeRef.current < SCAN_INTERVAL_MS) return
        lastScanTimeRef.current = now

        const v = videoRef.current
        const canvas = canvasRef.current
        if (!v || !canvas || v.readyState < v.HAVE_ENOUGH_DATA || v.videoWidth === 0) return

        const scale = Math.min(1, MAX_VIDEO_CANVAS_WIDTH / v.videoWidth)
        const width = Math.max(1, Math.floor(v.videoWidth * scale))
        const height = Math.max(1, Math.floor(v.videoHeight * scale))
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
        }

        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        ctx.drawImage(v, 0, 0, width, height)
        const imageData = ctx.getImageData(0, 0, width, height)
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        })
        if (decoded?.data) {
          handleDecodedPayload(decoded.data, 'camera')
        }
      }

      rafRef.current = window.requestAnimationFrame(scanLoop)
    }

    void startCamera()

    return () => {
      active = false
      stopCamera()
    }
  }, [])

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null)
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const objectUrl = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('无法读取该图片文件'))
        el.src = objectUrl
      })

      const scale = Math.min(1, MAX_IMAGE_CANVAS_WIDTH / Math.max(1, img.naturalWidth))
      const width = Math.max(1, Math.floor(img.naturalWidth * scale))
      const height = Math.max(1, Math.floor(img.naturalHeight * scale))

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) {
        throw new Error('浏览器暂不支持画布解码')
      }
      ctx.drawImage(img, 0, 0, width, height)
      const imageData = ctx.getImageData(0, 0, width, height)
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      })
      if (!decoded?.data) {
        setErrorMessage('未在图片中识别到清晰二维码，请裁剪放大二维码区域后重试')
        return
      }
      handleDecodedPayload(decoded.data, 'image')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '图片二维码解析失败')
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center modal-safe-overlay">
      <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/80">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm sm:text-base font-semibold text-zinc-100">
              扫描 2FA 二维码（纯本地离线识别）
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera()
              onClose()
            }}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* 摄像头实时取景框 */}
          <div className="relative w-full aspect-square max-h-72 rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`w-full h-full object-cover ${
                cameraState === 'active' ? 'opacity-100' : 'opacity-0 absolute'
              }`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraState === 'active' ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-48 h-48 relative rounded-2xl border border-emerald-400/35 shadow-[0_0_0_9999px_rgba(9,9,11,0.5)]">
                  <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-2 border-l-2 border-emerald-400 rounded-tl-xl" />
                  <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-2 border-r-2 border-emerald-400 rounded-tr-xl" />
                  <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-2 border-l-2 border-emerald-400 rounded-bl-xl" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-2 border-r-2 border-emerald-400 rounded-br-xl" />
                  <div className="absolute left-3 right-3 top-1/2 h-0.5 bg-emerald-400/80 shadow-[0_0_12px_rgba(16,185,129,0.9)] animate-pulse" />
                </div>
              </div>
            ) : (
              <div className="px-6 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto">
                  <Camera className="w-6 h-6 text-zinc-500" />
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{statusMessage}</p>
              </div>
            )}
          </div>

          {cameraState === 'active' && (
            <p className="text-center text-xs text-zinc-400">{statusMessage}</p>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 text-xs text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* 相册选图识别兜底 */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleImageFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-2.5 px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <ImageUp className="w-4 h-4 text-emerald-400" />
            从相册选择 2FA 二维码截图识别
          </button>

          <p className="text-center text-[11px] text-zinc-500">
            支持标准 Google / GitHub / Supabase / Cloudflare 两步验证二维码，图像绝不上传云端
          </p>
        </div>
      </div>
    </div>
  )
}
