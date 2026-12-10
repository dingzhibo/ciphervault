import { useEffect, useRef } from 'react'
import { Delete, RotateCcw } from 'lucide-react'
import { PIN_LENGTH } from '../lib/pinUnlock'

interface PinPadProps {
  value: string
  onChange: (next: string) => void
  onComplete?: (pin: string) => void
  disabled?: boolean
  hasError?: boolean
  enableKeyboard?: boolean
  caption?: string
}

const DIGIT_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const

export function PinPad({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  enableKeyboard = true,
  caption,
}: PinPadProps) {
  const completedRef = useRef(false)
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    if (value.length < PIN_LENGTH) {
      completedRef.current = false
    }
  }, [value])

  const appendDigit = (digit: string) => {
    if (disabled) return
    const current = valueRef.current
    if (current.length >= PIN_LENGTH) return
    const next = current + digit
    onChange(next)
    if (next.length === PIN_LENGTH && onComplete && !completedRef.current) {
      completedRef.current = true
      window.setTimeout(() => {
        onComplete(next)
      }, 60)
    }
  }

  const handleBackspace = () => {
    if (disabled) return
    const current = valueRef.current
    if (!current) return
    onChange(current.slice(0, -1))
  }

  const handleClear = () => {
    if (disabled) return
    if (!valueRef.current) return
    onChange('')
  }

  // 支持电脑端直接敲物理键盘数字键输入
  useEffect(() => {
    if (!enableKeyboard || disabled) return

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (/^\d$/.test(e.key)) {
        e.preventDefault()
        appendDigit(e.key)
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        handleBackspace()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        handleClear()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <div className="space-y-4 select-none">
      {caption && <p className="text-center text-xs text-zinc-400">{caption}</p>}

      {/* 顶部 6 位加密圆点指示器 */}
      <div className="flex items-center justify-center gap-3.5 py-1" aria-label="PIN 输入进度">
        {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
          const filled = idx < value.length
          return (
            <span
              key={idx}
              className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                hasError
                  ? 'border-rose-500/80 bg-rose-500/20'
                  : filled
                    ? 'border-emerald-400 bg-emerald-400 scale-110 shadow-[0_0_12px_rgba(16,185,129,0.55)]'
                    : 'border-zinc-700 bg-zinc-950'
              }`}
            />
          )
        })}
      </div>

      {/* 3x4 暗黑极客触控数字键盘 */}
      <div className="grid grid-cols-3 gap-2.5 max-w-[280px] mx-auto">
        {DIGIT_ROWS.flat().map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => appendDigit(digit)}
            className="h-12 rounded-xl bg-zinc-950/90 hover:bg-zinc-800/90 active:scale-95 active:bg-emerald-500/20 active:border-emerald-500/50 border border-zinc-800 text-lg font-mono font-semibold text-zinc-100 transition touch-manipulation cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleClear}
          title="清空"
          className="h-12 rounded-xl bg-zinc-950/60 hover:bg-zinc-800/80 active:scale-95 border border-zinc-800/80 text-xs text-zinc-400 hover:text-zinc-200 transition flex items-center justify-center gap-1 touch-manipulation cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          清空
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => appendDigit('0')}
          className="h-12 rounded-xl bg-zinc-950/90 hover:bg-zinc-800/90 active:scale-95 active:bg-emerald-500/20 active:border-emerald-500/50 border border-zinc-800 text-lg font-mono font-semibold text-zinc-100 transition touch-manipulation cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleBackspace}
          title="退格"
          aria-label="退格删除一位"
          className="h-12 rounded-xl bg-zinc-950/60 hover:bg-zinc-800/80 active:scale-95 border border-zinc-800/80 text-zinc-400 hover:text-zinc-100 transition flex items-center justify-center touch-manipulation cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <Delete className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
