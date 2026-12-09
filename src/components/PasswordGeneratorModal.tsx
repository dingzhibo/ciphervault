import { useState } from 'react'
import { Check, Copy, RefreshCw, Sparkles, X } from 'lucide-react'
import {
  DEFAULT_GENERATOR_OPTIONS,
  evaluatePasswordStrength,
  generateSecurePassword,
  type PasswordGeneratorOptions,
} from '../lib/passwordGenerator'

interface PasswordGeneratorModalProps {
  onClose: () => void
  onCopyText: (value: string, label: string, isSecret?: boolean) => void
}

export function PasswordGeneratorModal({
  onClose,
  onCopyText,
}: PasswordGeneratorModalProps) {
  const [options, setOptions] = useState<PasswordGeneratorOptions>(DEFAULT_GENERATOR_OPTIONS)
  const [generated, setGenerated] = useState<string>(() =>
    generateSecurePassword(DEFAULT_GENERATOR_OPTIONS),
  )
  const [copied, setCopied] = useState(false)

  const strength = evaluatePasswordStrength(generated)

  const updateAndRegenerate = (patch: Partial<PasswordGeneratorOptions>) => {
    const next = { ...options, ...patch }
    if (!next.uppercase && !next.lowercase && !next.numbers && !next.symbols) {
      return
    }
    setOptions(next)
    setGenerated(generateSecurePassword(next))
  }

  const handleCopy = () => {
    onCopyText(generated, '随机强密码', true)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/70">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-zinc-100">密码学随机密码生成器</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* 密码预览框 */}
          <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 space-y-3">
            <p className="font-mono text-base sm:text-lg text-emerald-300 break-all tracking-wider select-all">
              {generated}
            </p>
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-500 font-mono">
                熵值约 {strength.entropyBits} bits
              </span>
              <span className={`font-medium ${strength.textClass}`}>{strength.label}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((level) => (
                <div
                  key={level}
                  className={`h-1 rounded-full ${
                    strength.score >= level ? strength.barClass : 'bg-zinc-800'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* 长度滑块 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">密码长度</span>
              <span className="font-mono text-emerald-400 font-semibold">{options.length} 位</span>
            </div>
            <input
              type="range"
              min={8}
              max={48}
              value={options.length}
              onChange={(e) => updateAndRegenerate({ length: Number(e.target.value) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          {/* 字符集选项 */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {[
              { key: 'uppercase' as const, label: '大写字母 (A-Z)' },
              { key: 'lowercase' as const, label: '小写字母 (a-z)' },
              { key: 'numbers' as const, label: '数字 (0-9)' },
              { key: 'symbols' as const, label: '特殊符号 (!@#$)' },
            ].map((item) => (
              <label
                key={item.key}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border cursor-pointer transition select-none ${
                  options[item.key]
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-zinc-100'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                }`}
              >
                <input
                  type="checkbox"
                  checked={options[item.key]}
                  onChange={(e) => updateAndRegenerate({ [item.key]: e.target.checked })}
                  className="accent-emerald-500"
                />
                {item.label}
              </label>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={options.excludeAmbiguous}
              onChange={(e) => updateAndRegenerate({ excludeAmbiguous: e.target.checked })}
              className="accent-emerald-500"
            />
            排除易混淆字符（0 / O / 1 / l / I）
          </label>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setGenerated(generateSecurePassword(options))}
              className="flex-1 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              重新生成
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? '已复制' : '复制密码'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
