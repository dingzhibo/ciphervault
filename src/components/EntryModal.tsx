import { useEffect, useState } from 'react'
import { Eye, EyeOff, KeyRound, Link2, Plus, QrCode, Sparkles, X } from 'lucide-react'
import {
  BINDING_TYPES,
  BINDING_TYPE_MAP,
  CATEGORIES,
  REMIND_OPTIONS,
  type AccountBinding,
  type BindingType,
  type CategoryId,
  type VaultEntry,
} from '../types/vault'
import {
  DEFAULT_GENERATOR_OPTIONS,
  evaluatePasswordStrength,
  generateSecurePassword,
} from '../lib/passwordGenerator'
import { getTodayDateString } from '../lib/reminder'
import { generateTotpCode, parseTotpInput } from '../lib/totp'
import { inferBindingTypeFromValue } from '../lib/vaultLifecycle'
import { QrScannerModal, type ScannedTotpResult } from './QrScannerModal'

export type EntryFormInput = Omit<
  VaultEntry,
  'id' | 'createdAt' | 'updatedAt' | 'passwordHistory' | 'deletedAt'
>

interface EntryModalProps {
  initialEntry?: VaultEntry | null
  reusableBindings?: AccountBinding[]
  onClose: () => void
  onSave: (data: EntryFormInput, editingId?: string) => Promise<void>
}

const QUICK_PRESETS: Array<{
  title: string
  url: string
  category: CategoryId
  remindDays: number
}> = [
  { title: 'Google', url: 'https://accounts.google.com', category: 'work', remindDays: 90 },
  { title: 'QQ', url: 'https://im.qq.com', category: 'social', remindDays: 60 },
  { title: 'GitHub', url: 'https://github.com/login', category: 'dev', remindDays: 180 },
  { title: '微信', url: 'https://weixin.qq.com', category: 'social', remindDays: 60 },
  { title: 'Apple ID', url: 'https://appleid.apple.com', category: 'other', remindDays: 90 },
]

export function EntryModal({
  initialEntry,
  reusableBindings = [],
  onClose,
  onSave,
}: EntryModalProps) {
  const [title, setTitle] = useState(initialEntry?.title ?? '')
  const [url, setUrl] = useState(initialEntry?.url ?? '')
  const [username, setUsername] = useState(initialEntry?.username ?? '')
  const [password, setPassword] = useState(initialEntry?.password ?? '')
  const [totpSecret, setTotpSecret] = useState(initialEntry?.totpSecret ?? '')
  const [totpPreview, setTotpPreview] = useState<string | null>(null)
  const [totpWarning, setTotpWarning] = useState<string | null>(null)
  const [category, setCategory] = useState<CategoryId>(initialEntry?.category ?? 'social')
  const [bindings, setBindings] = useState<AccountBinding[]>(initialEntry?.bindings ?? [])
  const [newBindingType, setNewBindingType] = useState<BindingType>('phone')
  const [newBindingValue, setNewBindingValue] = useState('')
  const [recoveryInfo, setRecoveryInfo] = useState(initialEntry?.recoveryInfo ?? '')
  const [notes, setNotes] = useState(initialEntry?.notes ?? '')
  const [lastLoginAt, setLastLoginAt] = useState(
    initialEntry?.lastLoginAt || getTodayDateString(),
  )
  const [remindDays, setRemindDays] = useState<number>(initialEntry?.remindDays ?? 60)
  const [isPinned, setIsPinned] = useState<boolean>(initialEntry?.isPinned ?? false)

  const [showPassword, setShowPassword] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleQrDetected = ({ raw, parsed }: ScannedTotpResult) => {
    setTotpSecret(raw)
    if (!title.trim() && parsed.issuer) {
      setTitle(parsed.issuer)
    }
    if (!username.trim() && parsed.accountName) {
      setUsername(parsed.accountName)
    }
    setScannerOpen(false)
  }

  const strength = evaluatePasswordStrength(password)

  // 实时校验并预览 2FA 动态码，方便用户粘贴后立刻核对
  useEffect(() => {
    const trimmed = totpSecret.trim()
    if (!trimmed) {
      setTotpPreview(null)
      setTotpWarning(null)
      return
    }
    let active = true
    void generateTotpCode(trimmed)
      .then((res) => {
        if (active) {
          setTotpPreview(`${res.formattedCode}（${res.remainingSeconds}s）`)
          setTotpWarning(null)
        }
      })
      .catch((err) => {
        if (active) {
          setTotpPreview(null)
          setTotpWarning(err instanceof Error ? err.message : '2FA 密钥无效')
        }
      })
    return () => {
      active = false
    }
  }, [totpSecret])

  const applyPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    setTitle(preset.title)
    setUrl(preset.url)
    setCategory(preset.category)
    setRemindDays(preset.remindDays)
  }

  const handleGenerate = () => {
    setPassword(generateSecurePassword(DEFAULT_GENERATOR_OPTIONS))
    setShowPassword(true)
  }

  const addBinding = (type: BindingType, value: string) => {
    const trimmed = value.trim()
    if (!trimmed) return
    const exists = bindings.some(
      (b) => b.type === type && b.value.toLowerCase() === trimmed.toLowerCase(),
    )
    if (!exists) {
      setBindings((prev) => [...prev, { type, value: trimmed }])
    }
  }

  const handleBindingValueChange = (raw: string) => {
    setNewBindingValue(raw)
    const inferred = inferBindingTypeFromValue(raw, newBindingType)
    if (inferred !== newBindingType) {
      setNewBindingType(inferred)
    }
  }

  const handleAddBindingClick = () => {
    if (!newBindingValue.trim()) return
    addBinding(newBindingType, newBindingValue)
    setNewBindingValue('')
  }

  const removeBinding = (index: number) => {
    setBindings((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    setError(null)

    if (!title.trim()) {
      setError('请填写平台名称（例如 Google、QQ）')
      return
    }
    if (!username.trim()) {
      setError('请填写登录账号 / 邮箱 / 手机号')
      return
    }

    const trimmedTotp = totpSecret.trim()
    if (trimmedTotp) {
      try {
        parseTotpInput(trimmedTotp)
      } catch (err) {
        setError(err instanceof Error ? err.message : '2FA 密钥格式无效')
        return
      }
    }

    // 若用户在绑定输入框里填了内容但忘点“添加”，自动一并收入
    const finalBindings = [...bindings]
    if (newBindingValue.trim()) {
      const val = newBindingValue.trim()
      if (
        !finalBindings.some(
          (b) => b.type === newBindingType && b.value.toLowerCase() === val.toLowerCase(),
        )
      ) {
        finalBindings.push({ type: newBindingType, value: val })
      }
    }

    setSaving(true)
    try {
      await onSave(
        {
          title: title.trim(),
          url: url.trim(),
          username: username.trim(),
          password,
          totpSecret: trimmedTotp || undefined,
          category,
          bindings: finalBindings.length > 0 ? finalBindings : undefined,
          recoveryInfo: recoveryInfo.trim(),
          notes: notes.trim(),
          lastLoginAt: lastLoginAt || getTodayDateString(),
          remindDays,
          isPinned,
        },
        initialEntry?.id,
      )
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center modal-safe-overlay overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/70">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              {initialEntry ? '编辑账号记录' : '新增加密账号'}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {initialEntry
                ? '修改密码时会自动保留最近 5 次历史旧密码，防止改错丢失'
                : '保存后将立即在本地通过 AES-256-GCM 加密落盘'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {!initialEntry && (
            <div className="space-y-1.5">
              <span className="text-[11px] text-zinc-500">常用平台快捷填充：</span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 transition cursor-pointer"
                  >
                    + {preset.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">
                平台名称 <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="如：Google 主号、QQ 小号"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">分类标签</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm text-zinc-100 outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">登录网址（可选）</label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="如：https://accounts.google.com"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">
              登录账号 / 邮箱 / QQ号 <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="如：name@gmail.com 或 12345678"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-zinc-300">登录密码</label>
              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                生成 16 位强密码
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入或自动生成密码"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 pl-3 pr-10 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {password.length > 0 && (
              <div className="flex items-center gap-2 pt-0.5">
                <div className="flex-1 grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((level) => (
                    <div
                      key={level}
                      className={`h-1 rounded-full ${
                        strength.score >= level ? strength.barClass : 'bg-zinc-800'
                      }`}
                    />
                  ))}
                </div>
                <span className={`text-[11px] font-medium ${strength.textClass}`}>
                  {strength.label}
                </span>
              </div>
            )}
          </div>

          {/* 2FA TOTP 二步验证密钥 */}
          <div className="space-y-2 rounded-xl bg-emerald-500/5 border border-emerald-500/20 p-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-medium text-emerald-300 inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                2FA 动态验证码密钥（可选，支持扫码或粘贴）
              </label>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-medium text-emerald-300 transition cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                扫码 / 选图
              </button>
            </div>
            <input
              type="text"
              value={totpSecret}
              onChange={(e) => setTotpSecret(e.target.value)}
              placeholder="点击右上角扫码，或手动粘贴 Base32 密钥 / otpauth://totp/... 链接"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none"
            />
            {totpPreview && (
              <p className="text-xs font-mono font-semibold text-emerald-300">
                实时动态码预览：{totpPreview}
              </p>
            )}
            {totpWarning && <p className="text-[11px] text-rose-400">{totpWarning}</p>}
          </div>

          {/* 结构化绑定媒介标签（用于按手机号/邮箱反查账号） */}
          <div className="space-y-3 rounded-xl bg-zinc-950/60 border border-zinc-800/80 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-emerald-400" />
                关联绑定（手机 / 邮箱 / 第三方）
              </label>
              <span className="text-[10px] text-zinc-500">自动识别邮箱与手机</span>
            </div>

            {bindings.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {bindings.map((b, idx) => {
                  const meta = BINDING_TYPE_MAP[b.type] ?? BINDING_TYPE_MAP.other
                  return (
                    <span
                      key={`${b.type}-${b.value}-${idx}`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${meta.badgeClass}`}
                    >
                      <span>{meta.label}:</span>
                      <span className="font-mono">{b.value}</span>
                      <button
                        type="button"
                        onClick={() => removeBinding(idx)}
                        className="hover:text-white cursor-pointer"
                        title="移除此绑定标签"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )
                })}
              </div>
            )}

            {/* 直观可点选的绑定类型胶囊（不再隐藏在下拉框里） */}
            <div className="flex flex-wrap gap-1.5">
              {BINDING_TYPES.map((bt) => {
                const shortLabel =
                  bt.id === 'phone'
                    ? '手机'
                    : bt.id === 'email'
                      ? '邮箱'
                      : bt.id === 'wechat'
                        ? '微信'
                        : bt.id === 'qq'
                          ? 'QQ'
                          : bt.id === 'apple'
                            ? 'Apple'
                            : bt.id === 'github'
                              ? 'GitHub'
                              : '其他'
                const active = newBindingType === bt.id
                return (
                  <button
                    key={bt.id}
                    type="button"
                    onClick={() => setNewBindingType(bt.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                      active
                        ? `${bt.badgeClass} ring-1 ring-current/30`
                        : 'bg-zinc-900/90 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {shortLabel}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newBindingValue}
                onChange={(e) => handleBindingValueChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddBindingClick()
                  }
                }}
                placeholder={BINDING_TYPE_MAP[newBindingType].placeholder}
                className="flex-1 min-w-0 rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none"
              />
              <button
                type="button"
                onClick={handleAddBindingClick}
                className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-medium text-emerald-300 inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                添加
              </button>
            </div>

            {(() => {
              const unusedReusable = reusableBindings.filter(
                (rb) =>
                  !bindings.some(
                    (b) =>
                      b.type === rb.type && b.value.toLowerCase() === rb.value.toLowerCase(),
                  ),
              )
              if (unusedReusable.length === 0) return null
              return (
                <div className="space-y-1 pt-0.5">
                  <span className="text-[11px] text-zinc-500">点选复用已有绑定：</span>
                  <div className="flex flex-wrap gap-1.5">
                    {unusedReusable.slice(0, 8).map((rb, idx) => (
                      <button
                        key={`${rb.type}-${rb.value}-${idx}`}
                        type="button"
                        onClick={() => addBinding(rb.type, rb.value)}
                        className="px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                      >
                        + {BINDING_TYPE_MAP[rb.type].label}: {rb.value}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}
          </div>

          {/* 防遗忘提醒区 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 p-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">上次登录日期</label>
              <input
                type="date"
                value={lastLoginAt}
                onChange={(e) => setLastLoginAt(e.target.value)}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm font-mono text-zinc-100 outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">防遗忘 / 防回收提醒</label>
              <select
                value={remindDays}
                onChange={(e) => setRemindDays(Number(e.target.value))}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm text-zinc-100 outline-none"
              >
                {REMIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">
              补充找回线索（可选文本说明）
            </label>
            <input
              type="text"
              value={recoveryInfo}
              onChange={(e) => setRecoveryInfo(e.target.value)}
              placeholder="如：密保问题提示、特殊登录方式说明等"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">备注（可选）</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="其他补充说明，如用途、子账号说明等"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none resize-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-950 accent-emerald-500"
            />
            置顶显示在列表最前面
          </label>

          {error && (
            <p className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300 transition cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-700 text-zinc-950 text-xs font-semibold transition cursor-pointer"
            >
              {saving ? '加密保存中...' : initialEntry ? '保存修改' : '加密写入保险箱'}
            </button>
          </div>
        </form>
      </div>

      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={handleQrDetected}
        />
      )}
    </div>
  )
}
