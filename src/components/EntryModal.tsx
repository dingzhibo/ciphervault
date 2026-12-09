import { useState } from 'react'
import { Eye, EyeOff, Sparkles, X } from 'lucide-react'
import {
  CATEGORIES,
  REMIND_OPTIONS,
  type CategoryId,
  type VaultEntry,
} from '../types/vault'
import {
  DEFAULT_GENERATOR_OPTIONS,
  evaluatePasswordStrength,
  generateSecurePassword,
} from '../lib/passwordGenerator'
import { getTodayDateString } from '../lib/reminder'

export type EntryFormInput = Omit<VaultEntry, 'id' | 'createdAt' | 'updatedAt'>

interface EntryModalProps {
  initialEntry?: VaultEntry | null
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

export function EntryModal({ initialEntry, onClose, onSave }: EntryModalProps) {
  const [title, setTitle] = useState(initialEntry?.title ?? '')
  const [url, setUrl] = useState(initialEntry?.url ?? '')
  const [username, setUsername] = useState(initialEntry?.username ?? '')
  const [password, setPassword] = useState(initialEntry?.password ?? '')
  const [category, setCategory] = useState<CategoryId>(initialEntry?.category ?? 'social')
  const [recoveryInfo, setRecoveryInfo] = useState(initialEntry?.recoveryInfo ?? '')
  const [notes, setNotes] = useState(initialEntry?.notes ?? '')
  const [lastLoginAt, setLastLoginAt] = useState(
    initialEntry?.lastLoginAt || getTodayDateString(),
  )
  const [remindDays, setRemindDays] = useState<number>(initialEntry?.remindDays ?? 60)
  const [isPinned, setIsPinned] = useState<boolean>(initialEntry?.isPinned ?? false)

  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const strength = evaluatePasswordStrength(password)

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

    setSaving(true)
    try {
      await onSave(
        {
          title: title.trim(),
          url: url.trim(),
          username: username.trim(),
          password,
          category,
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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/70">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              {initialEntry ? '编辑账号记录' : '新增加密账号'}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              保存后将立即在本地通过 AES-256-GCM 重新加密落盘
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
              关联绑定与找回线索（最容易忘的信息）
            </label>
            <input
              type="text"
              value={recoveryInfo}
              onChange={(e) => setRecoveryInfo(e.target.value)}
              placeholder="如：绑定手机尾号 8821 / 辅助邮箱 abc@qq.com / 开启 Google 验证器"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">备注（可选）</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="其他补充说明，如用途、子账号说明、密保提示等"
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
    </div>
  )
}
