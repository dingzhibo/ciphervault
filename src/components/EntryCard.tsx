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
} from 'lucide-react'
import { BINDING_TYPE_MAP, CATEGORY_MAP, type VaultEntry } from '../types/vault'
import { getReminderStatus } from '../lib/reminder'
import { evaluatePasswordStrength } from '../lib/passwordGenerator'
import { generateTotpCode, type TotpCodeResult } from '../lib/totp'

interface EntryCardProps {
  entry: VaultEntry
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

export function EntryCard({
  entry,
  onEdit,
  onDelete,
  onTogglePin,
  onCheckIn,
  onCopyText,
}: EntryCardProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [revealedHistoryIdx, setRevealedHistoryIdx] = useState<number | null>(null)
  const [copiedField, setCopiedField] = useState<'username' | 'password' | 'totp' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [totp, setTotp] = useState<TotpCodeResult | null>(null)
  const [totpError, setTotpError] = useState<string | null>(null)

  const category = CATEGORY_MAP[entry.category] ?? CATEGORY_MAP.other
  const reminder = getReminderStatus(entry)
  const strength = evaluatePasswordStrength(entry.password)
  const safeHref = getSafeHref(entry.url)
  const historyList = entry.passwordHistory ?? []
  const bindings = entry.bindings ?? []

  // 若配置了 2FA TOTP 密钥，每秒自动刷新动态验证码与剩余倒计时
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

  const handleCopy = (field: 'username' | 'password' | 'totp', value: string) => {
    if (!value) return
    const labelMap = {
      username: `${entry.title} 账号`,
      password: `${entry.title} 密码`,
      totp: `${entry.title} 2FA 动态码`,
    }
    onCopyText(value, labelMap[field], field !== 'username')
    setCopiedField(field)
    window.setTimeout(() => {
      setCopiedField((cur) => (cur === field ? null : cur))
    }, 1800)
  }

  const borderAccentClass =
    reminder.level === 'overdue'
      ? 'border-rose-500/45 shadow-[0_0_24px_rgba(244,63,94,0.08)]'
      : reminder.level === 'soon'
        ? 'border-amber-500/40'
        : 'border-zinc-800/90 hover:border-zinc-700'

  const reminderBadgeClass =
    reminder.level === 'overdue'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : reminder.level === 'soon'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : reminder.level === 'ok'
          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
          : 'bg-zinc-800/70 text-zinc-400 border-zinc-700/60'

  const avatarLetter = (entry.title.trim()[0] || '?').toUpperCase()
  const totpUrgent = totp !== null && totp.remainingSeconds <= 5
  const totpPercent = totp ? Math.round((totp.remainingSeconds / totp.period) * 100) : 0

  return (
    <article
      className={`group rounded-2xl bg-zinc-900/75 backdrop-blur border p-4 sm:p-5 transition flex flex-col justify-between gap-4 ${borderAccentClass}`}
    >
      {/* 头部：平台信息 + 快捷图标 */}
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center font-mono text-base font-semibold text-emerald-400 shrink-0">
              {avatarLetter}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-semibold text-zinc-100 truncate">
                  {entry.title}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${category.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${category.dotClass}`} />
                  {category.label}
                </span>
              </div>
              {safeHref ? (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-emerald-400 transition mt-0.5 max-w-full truncate"
                >
                  <span className="truncate">{entry.url}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ) : (
                <p className="text-xs text-zinc-600 mt-0.5 font-mono">
                  更新于 {entry.updatedAt.slice(0, 10)}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onTogglePin(entry.id)}
            title={entry.isPinned ? '取消置顶' : '置顶此账号'}
            className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
              entry.isPinned
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                : 'bg-zinc-950/60 border-zinc-800 text-zinc-500 hover:text-zinc-200'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 凭据区：账号 + 密码 + 2FA 动态码 */}
        <div className="space-y-2">
          <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/80 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                ACCOUNT
              </span>
              <p className="text-xs sm:text-sm font-mono text-zinc-200 truncate select-all">
                {entry.username || '未填写账号'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('username', entry.username)}
              disabled={!entry.username}
              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-100 disabled:opacity-40 transition cursor-pointer shrink-0"
              title="复制账号"
            >
              {copiedField === 'username' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/80 px-3 py-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                    PASSWORD
                  </span>
                  {entry.password && (
                    <span className={`text-[10px] ${strength.textClass}`}>· {strength.label}</span>
                  )}
                </div>
                <p className="text-xs sm:text-sm font-mono text-zinc-100 truncate tracking-wider">
                  {entry.password
                    ? showPassword
                      ? entry.password
                      : '••••••••••••'
                    : '未填写密码'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={!entry.password}
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-100 disabled:opacity-40 transition cursor-pointer"
                  title={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('password', entry.password)}
                  disabled={!entry.password}
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-emerald-300 disabled:opacity-40 transition cursor-pointer"
                  title="复制密码"
                >
                  {copiedField === 'password' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* 历史密码折叠区 */}
            {historyList.length > 0 && (
              <div className="pt-1.5 border-t border-zinc-800/70">
                <button
                  type="button"
                  onClick={() => setShowHistory((prev) => !prev)}
                  className="text-[11px] text-zinc-500 hover:text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <History className="w-3 h-3" />
                  <span>历史旧密码 ({historyList.length})</span>
                  {showHistory ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>

                {showHistory && (
                  <div className="mt-2 space-y-1.5">
                    {historyList.map((item, idx) => {
                      const revealed = revealedHistoryIdx === idx
                      return (
                        <div
                          key={`${item.changedAt}-${idx}`}
                          className="rounded-lg bg-zinc-900/90 border border-zinc-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-zinc-300 break-all">
                              {revealed ? item.password : '••••••••••'}
                            </span>
                            <span className="block text-[10px] text-zinc-500 font-mono">
                              替换于 {item.changedAt.slice(0, 16).replace('T', ' ')}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setRevealedHistoryIdx(revealed ? null : idx)}
                              className="p-1 rounded bg-zinc-950 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                              title={revealed ? '隐藏' : '查看旧密码'}
                            >
                              {revealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onCopyText(item.password, `${entry.title} 历史密码`, true)
                              }
                              className="p-1 rounded bg-zinc-950 text-zinc-400 hover:text-emerald-300 cursor-pointer"
                              title="复制旧密码"
                            >
                              <Copy className="w-3 h-3" />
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

          {/* 2FA TOTP 实时动态码区块 */}
          {entry.totpSecret && (
            <div className="rounded-xl bg-emerald-500/6 border border-emerald-500/25 px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-emerald-400/90 font-mono">
                    <KeyRound className="w-3 h-3" />
                    2FA TOTP 动态验证码
                  </span>
                  {totp ? (
                    <p
                      className={`text-base sm:text-lg font-mono font-bold tracking-widest mt-0.5 ${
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
                      onClick={() => handleCopy('totp', totp.code)}
                      className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/30 text-emerald-300 transition cursor-pointer"
                      title="复制 2FA 动态码"
                    >
                      {copiedField === 'totp' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              {totp && (
                <div className="h-1 w-full rounded-full bg-zinc-900 overflow-hidden">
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
        </div>

        {/* 结构化绑定标签 + 关联绑定备注 */}
        {(bindings.length > 0 || entry.recoveryInfo || entry.notes) && (
          <div className="rounded-xl bg-zinc-950/50 border border-zinc-800/60 p-3 space-y-2 text-xs">
            {bindings.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {bindings.map((b, i) => {
                  const meta = BINDING_TYPE_MAP[b.type] ?? BINDING_TYPE_MAP.other
                  return (
                    <span
                      key={`${b.type}-${b.value}-${i}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${meta.badgeClass}`}
                    >
                      <span>{meta.label}:</span>
                      <span className="font-mono">{b.value}</span>
                    </span>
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
              <p className="text-zinc-500 leading-relaxed break-words">{entry.notes}</p>
            )}
          </div>
        )}
      </div>

      {/* 底部：防回收登录状态 + 操作区 */}
      <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] border w-fit max-w-full ${reminderBadgeClass}`}
          >
            <Clock className="w-3 h-3 shrink-0" />
            <span className="truncate">{reminder.label}</span>
          </span>
          {entry.lastLoginAt && (
            <span className="text-[11px] text-zinc-500 font-mono pl-0.5">
              上次登录: {entry.lastLoginAt}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {entry.remindDays > 0 && (
            <button
              type="button"
              onClick={() => onCheckIn(entry.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer border ${
                reminder.level === 'overdue' || reminder.level === 'soon'
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                  : 'bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border-zinc-800'
              }`}
              title="将上次登录日期刷新为今天"
            >
              <CalendarCheck2 className="w-3.5 h-3.5" />
              已登录打卡
            </button>
          )}
          <button
            type="button"
            onClick={() => onEdit(entry)}
            className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
            title="编辑账号"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          {confirmDelete ? (
            <button
              type="button"
              onClick={() => onDelete(entry.id)}
              onMouseLeave={() => setConfirmDelete(false)}
              className="px-2 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-medium transition cursor-pointer"
            >
              移入回收站
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="p-1.5 rounded-lg bg-zinc-950 hover:bg-rose-500/15 border border-zinc-800 hover:border-rose-500/35 text-zinc-400 hover:text-rose-400 transition cursor-pointer"
              title="移入 30 天回收站"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
