import { useState } from 'react'
import { Check, Copy, RefreshCw } from 'lucide-react'
import {
  DEFAULT_GENERATOR_OPTIONS,
  evaluatePasswordStrength,
  generateSecurePassword,
  type PasswordGeneratorOptions,
} from '../lib/passwordGenerator'

interface GeneratorViewProps {
  onCopyText: (value: string, label: string, isSecret?: boolean) => void
}

export function GeneratorView({ onCopyText }: GeneratorViewProps) {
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
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <section className="space-y-4">
      {/* 密码结果展示卡 */}
      <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
        <p className="font-mono text-xl sm:text-2xl text-emerald-300 break-all tracking-wider leading-relaxed select-all min-h-[3.5rem] flex items-center">
          {generated}
        </p>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-500 font-mono">熵值约 {strength.entropyBits} bits</span>
            <span className={`font-medium ${strength.textClass}`}>{strength.label}</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((level) => (
              <div
                key={level}
                className={`h-1.5 rounded-full transition-colors ${
                  strength.score >= level ? strength.barClass : 'bg-zinc-800'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setGenerated(generateSecurePassword(options))}
            className="py-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-sm font-medium text-zinc-200 inline-flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            重新生成
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? '已复制' : '复制密码'}
          </button>
        </div>
      </div>

      {/* 参数调节分组卡 */}
      <div className="rounded-2xl bg-zinc-900/75 border border-zinc-800/90 divide-y divide-zinc-800/70 overflow-hidden">
        {/* 长度调节 */}
        <div className="px-4 py-4 space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <span className="text-zinc-200 font-medium">密码长度</span>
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

        {/* 字符集 */}
        <div className="px-4 py-4 space-y-2.5">
          <span className="block text-xs text-zinc-500">包含字符类型</span>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              { key: 'uppercase' as const, label: '大写字母', sample: 'A-Z' },
              { key: 'lowercase' as const, label: '小写字母', sample: 'a-z' },
              { key: 'numbers' as const, label: '数字', sample: '0-9' },
              { key: 'symbols' as const, label: '符号', sample: '!@#$' },
            ].map((item) => {
              const checked = options[item.key]
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => updateAndRegenerate({ [item.key]: !checked })}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border transition cursor-pointer ${
                    checked
                      ? 'bg-emerald-500/12 border-emerald-500/40 text-zinc-100'
                      : 'bg-zinc-950/70 border-zinc-800 text-zinc-500'
                  }`}
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="font-mono text-[11px] opacity-75">{item.sample}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* 排除易混淆字符 */}
        <button
          type="button"
          onClick={() => updateAndRegenerate({ excludeAmbiguous: !options.excludeAmbiguous })}
          className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-zinc-800/30 transition cursor-pointer"
        >
          <div>
            <p className="text-sm text-zinc-200">排除易混淆字符</p>
            <p className="text-xs text-zinc-500 font-mono mt-0.5">0 / O / 1 / l / I</p>
          </div>
          <span
            className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
              options.excludeAmbiguous ? 'bg-emerald-500 justify-end' : 'bg-zinc-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow" />
          </span>
        </button>
      </div>
    </section>
  )
}
