import { useState } from 'react'
import {
  CalendarCheck2,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  Pencil,
  Pin,
  Trash2,
} from 'lucide-react'
import { CATEGORY_MAP, type VaultEntry } from '../types/vault'
import { getReminderStatus } from '../lib/reminder'
import { evaluatePasswordStrength } from '../lib/passwordGenerator'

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
  const [copiedField, setCopiedField] = useState<'username' | 'password' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const category = CATEGORY_MAP[entry.category] ?? CATEGORY_MAP.other
  const reminder = getReminderStatus(entry)
  const strength = evaluatePasswordStrength(entry.password)
  const safeHref = getSafeHref(entry.url)

  const handleCopy = (field: 'username' | 'password', value: string) => {
    if (!value) return
    onCopyText(value, field === 'password' ? `${entry.title} 密码` : `${entry.title} 账号`, field === 'password')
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

        {/* 凭据区：账号 + 密码 */}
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

          <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/80 px-3 py-2 flex items-center justify-between gap-2">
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
        </div>

        {/* 关联绑定与备注信息 */}
        {(entry.recoveryInfo || entry.notes) && (
          <div className="rounded-xl bg-zinc-950/50 border border-zinc-800/60 p-3 space-y-1.5 text-xs">
            {entry.recoveryInfo && (
              <div className="flex items-start gap-2 text-zinc-300">
                <Link2 className="w-3.5 h-3.5 text-emerald-400/80 shrink-0 mt-0.5" />
                <span className="leading-relaxed break-words">{entry.recoveryInfo}</span>
              </div>
            )}
            {entry.notes && (
              <p className="text-zinc-500 leading-relaxed break-words pl-5">{entry.notes}</p>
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
              确认删除
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="p-1.5 rounded-lg bg-zinc-950 hover:bg-rose-500/15 border border-zinc-800 hover:border-rose-500/35 text-zinc-400 hover:text-rose-400 transition cursor-pointer"
              title="删除账号"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
