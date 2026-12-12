import { useEffect, useState } from 'react'
import {
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Link2,
  Pencil,
  Pin,
  Trash2,
  X,
} from 'lucide-react'
import { BINDING_TYPE_MAP, CATEGORY_MAP, type VaultEntry } from '../types/vault'
import { getReminderStatus } from '../lib/reminder'
import { evaluatePasswordStrength } from '../lib/passwordGenerator'
import { generateTotpCode, type TotpCodeResult } from '../lib/totp'

interface EntryDetailSheetProps {
  entry: VaultEntry
  onClose: () => void
  onEdit: (entry: VaultEntry) => void
  onDelete: (id: string) => void
  onTogglePin: (id: string) => void
  onCheckIn: (id: string) => void
  onCopyText: (value: string, label: string, isSecret?: boolean) => void
}

function getSafeHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(withProtocol)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

export function EntryDetailSheet({
  entry,
  onClose,
  onEdit,
  onDelete,
  onTogglePin,
  onCheckIn,
  onCopyText,
}: EntryDetailSheetProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [revealedHistoryIdx, setRevealedHistoryIdx] = useState<number | null>(null)
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [totp, setTotp] = useState<TotpCodeResult | null>(null)
  const [totpError, setTotpError] = useState<string | null>(null)

  const category = CATEGORY_MAP[entry.category] ?? CATEGORY_MAP.other
  const reminder = getReminderStatus(entry)
  const strength = evaluatePasswordStrength(entry.password)
  const safeHref = getSafeHref(entry.url)
  const historyList = entry.passwordHistory ?? []
  const bindings = entry.bindings ?? []
  const avatarLetter = (entry.title.trim()[0] || '?').toUpperCase()

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  useEffect(() => {
    const secret = entry.totpSecret?.trim()
    if (!secret) {
      setTotp(null)
      setTotpError(null)
      return
    }
    let active = true
    const refresh = async () => {
      try {
        const result = await generateTotpCode(secret)
        if (active) {
          setTotp(result)
          setTotpError(null)
        }
      } catch (err) {
        if (active) {
          setTotp(null)
          setTotpError(err instanceof Error ? err.message : '2FA 密钥格式无效')
        }
      }
    }
    void refresh()
    const timer = window.setInterval(() => {
      void refresh()
    }, 1000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [entry.totpSecret])

  const triggerCopy = (key: string, value: string, label: string, isSecret: boolean) => {
    if (!value) return
    onCopyText(value, label, isSecret)
    setCopiedField(key)
    window.setTimeout(() => {
      setCopiedField((cur) => (cur === key ? null : cur))
    }, 1600)
  }

  const reminderBadgeClass =
    reminder.level === 'overdue'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : reminder.level === 'soon'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : reminder.level === 'ok'
          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
          : 'bg-zinc-800/80 text-zinc-400 border-zinc-700/60'

  const totpUrgent = totp !== null && totp.remainingSeconds <= 5
  const totpPercent = totp ? Math.round((totp.remainingSeconds / totp.period) * 100) : 0

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 移动端抽屉顶部拖拽条 */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* 详情头部 */}
        <div className="flex items-center justify-between gap-3 px-5 pt-2 sm:pt-4 pb-3.5 border-b border-zinc-800/80 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-center font-mono text-lg font-semibold text-emerald-400 shrink-0">
              {avatarLetter}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-zinc-100 truncate">{entry.title}</h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] border shrink-0 ${category.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${category.dotClass}`} />
                  {category.label}
                </span>
              </div>
              <p className="text-[11px] font-mono text-zinc-500 mt-0.5 truncate">
                更新于 {entry.updatedAt.slice(0, 10)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onTogglePin(entry.id)}
              title={entry.isPinned ? '取消置顶' : '置顶'}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                entry.isPinned
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="w-9 h-9 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 可滚动内容区 */}
        <div className="overflow-y-auto px-5 py-4 space-y-3.5">
          {/* 1. 凭据分组卡 */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 divide-y divide-zinc-800/70 overflow-hidden">
            {/* 账号 */}
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[11px] text-zinc-500">登录账号</span>
                <p className="text-sm font-mono text-zinc-100 truncate select-all mt-0.5">
                  {entry.username || '未填写'}
                </p>
              </div>
              <button
                type="button"
                disabled={!entry.username}
                onClick={() => triggerCopy('username', entry.username, `${entry.title} 账号`, false)}
                className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 disabled:opacity-30 flex items-center justify-center transition cursor-pointer shrink-0"
                title="复制账号"
              >
                {copiedField === 'username' ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* 密码 */}
            <div className="px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-zinc-500">密码</span>
                    {entry.password && (
                      <span className={`text-[10px] ${strength.textClass}`}>· {strength.label}</span>
                    )}
                  </div>
                  <p className="text-sm font-mono text-zinc-100 break-all tracking-wider mt-0.5">
                    {entry.password
                      ? showPassword
                        ? entry.password
                        : '••••••••••••'
                      : '未填写'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!entry.password}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 disabled:opacity-30 flex items-center justify-center transition cursor-pointer"
                    title={showPassword ? '隐藏密码' : '显示密码'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    disabled={!entry.password}
                    onClick={() =>
                      triggerCopy('password', entry.password, `${entry.title} 密码`, true)
                    }
                    className="w-9 h-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 disabled:opacity-30 flex items-center justify-center transition cursor-pointer"
                    title="复制密码"
                  >
                    {copiedField === 'password' ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {historyList.length > 0 && (
                <div className="pt-2 border-t border-zinc-800/60">
                  <button
                    type="button"
                    onClick={() => setShowHistory((prev) => !prev)}
                    className="text-xs text-zinc-500 hover:text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>历史旧密码 ({historyList.length})</span>
                    {showHistory ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {showHistory && (
                    <div className="mt-2 space-y-1.5">
                      {historyList.map((item, idx) => {
                        const revealed = revealedHistoryIdx === idx
                        return (
                          <div
                            key={`${item.changedAt}-${idx}`}
                            className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-zinc-200 break-all">
                                {revealed ? item.password : '••••••••••'}
                              </span>
                              <span className="block text-[10px] text-zinc-500 font-mono">
                                {item.changedAt.slice(0, 16).replace('T', ' ')}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setRevealedHistoryIdx(revealed ? null : idx)}
                                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                              >
                                {revealed ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerCopy(
                                    `hist-${idx}`,
                                    item.password,
                                    `${entry.title} 历史密码`,
                                    true,
                                  )
                                }
                                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-emerald-300 cursor-pointer"
                              >
                                {copiedField === `hist-${idx}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2FA 动态码 */}
            {entry.totpSecret && (
              <div className="px-4 py-3 bg-emerald-500/[0.04] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                      <KeyRound className="w-3 h-3" />
                      2FA 动态验证码
                    </span>
                    {totp ? (
                      <p
                        className={`text-xl font-mono font-bold tracking-[0.2em] mt-0.5 ${
                          totpUrgent ? 'text-amber-300' : 'text-emerald-300'
                        }`}
                      >
                        {totp.formattedCode}
                      </p>
                    ) : (
                      <p className="text-xs text-rose-400 mt-0.5">{totpError ?? '计算中...'}</p>
                    )}
                  </div>
                  {totp && (
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-mono font-semibold ${
                          totpUrgent ? 'text-amber-300' : 'text-zinc-400'
                        }`}
                      >
                        {totp.remainingSeconds}s
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          triggerCopy('totp', totp.code, `${entry.title} 2FA 动态码`, true)
                        }
                        className="w-9 h-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 flex items-center justify-center transition cursor-pointer"
                        title="复制 2FA 验证码"
                      >
                        {copiedField === 'totp' ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
                {totp && (
                  <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        totpUrgent ? 'bg-amber-400' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${totpPercent}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* 网址 */}
            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-900/70 transition"
              >
                <div className="min-w-0">
                  <span className="block text-[11px] text-zinc-500">网址</span>
                  <p className="text-xs font-mono text-emerald-400 truncate mt-0.5">{entry.url}</p>
                </div>
                <ExternalLink className="w-4 h-4 text-zinc-500 shrink-0" />
              </a>
            )}
          </div>

          {/* 2. 绑定线索与备注 */}
          {(bindings.length > 0 || entry.recoveryInfo || entry.notes) && (
            <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800/80 px-4 py-3 space-y-2.5 text-xs">
              {bindings.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {bindings.map((b, i) => {
                    const meta = BINDING_TYPE_MAP[b.type] ?? BINDING_TYPE_MAP.other
                    return (
                      <button
                        key={`${b.type}-${b.value}-${i}`}
                        type="button"
                        onClick={() =>
                          triggerCopy(`bind-${i}`, b.value, `${meta.label}`, false)
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition hover:opacity-90 ${meta.badgeClass}`}
                        title="点击复制绑定线索"
                      >
                        <span>{meta.label}:</span>
                        <span className="font-mono">{b.value}</span>
                      </button>
                    )
                  })}
                </div>
              )}
              {entry.recoveryInfo && (
                <div className="flex items-start gap-2 text-zinc-300">
                  <Link2 className="w-3.5 h-3.5 text-emerald-400/80 shrink-0 mt-0.5" />
                  <span className="leading-relaxed break-words">{entry.recoveryInfo}</span>
                </div>
              )}
              {entry.notes && (
                <p className="text-zinc-400 leading-relaxed break-words">{entry.notes}</p>
              )}
            </div>
          )}

          {/* 3. 登录提醒状态行 */}
          <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800/80 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] border ${reminderBadgeClass}`}
              >
                <Clock className="w-3 h-3 shrink-0" />
                {reminder.label}
              </span>
              {entry.lastLoginAt && (
                <p className="text-[11px] text-zinc-500 font-mono">
                  上次登录：{entry.lastLoginAt}
                </p>
              )}
            </div>
            {entry.remindDays > 0 && (
              <button
                type="button"
                onClick={() => onCheckIn(entry.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  reminder.level === 'overdue' || reminder.level === 'soon'
                    ? 'bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
                }`}
              >
                <CalendarCheck2 className="w-3.5 h-3.5" />
                已登录打卡
              </button>
            )}
          </div>
        </div>

        {/* 底部操作栏 */}
        <div className="px-5 py-3.5 border-t border-zinc-800/80 bg-zinc-950/70 safe-pb flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose()
              onEdit(entry)
            }}
            className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            编辑账号
          </button>

          {confirmDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(entry.id)
                onClose()
              }}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition cursor-pointer"
            >
              确认移入回收站
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-4 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-sm font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              删除
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
