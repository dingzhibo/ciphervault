import { useState } from 'react'
import { Check, ChevronRight, Copy, Pin } from 'lucide-react'
import { CATEGORY_MAP, type VaultEntry } from '../types/vault'
import { getReminderStatus } from '../lib/reminder'

interface EntryCardProps {
  entry: VaultEntry
  onSelect: (entry: VaultEntry) => void
  onCopyText: (value: string, label: string, isSecret?: boolean) => void
}

/**
 * 原生 App 风格高密度账号列表行（约 66px 高，一屏可展示 6~8 个账号）。
 * 右侧支持一键复制密码，点击整行弹出详情抽屉查看 2FA、明文密码、历史记录与打卡。
 */
export function EntryCard({ entry, onSelect, onCopyText }: EntryCardProps) {
  const [copiedPwd, setCopiedPwd] = useState(false)

  const category = CATEGORY_MAP[entry.category] ?? CATEGORY_MAP.other
  const reminder = getReminderStatus(entry)
  const avatarLetter = (entry.title.trim()[0] || '?').toUpperCase()

  const handleQuickCopyPassword = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!entry.password) return
    onCopyText(entry.password, `${entry.title} 密码`, true)
    setCopiedPwd(true)
    window.setTimeout(() => setCopiedPwd(false), 1500)
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(entry)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(entry)
        }
      }}
      className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-800/40 active:bg-zinc-800/70 transition cursor-pointer text-left select-none"
    >
      {/* 左侧图标 + 分类色点 / 置顶角标 */}
      <div className="relative w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800/90 flex items-center justify-center font-mono text-base font-semibold text-emerald-400 shrink-0">
        {avatarLetter}
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-zinc-900 ${category.dotClass}`}
          title={category.label}
        />
        {entry.isPinned && (
          <span
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center ring-2 ring-zinc-900"
            title="已置顶"
          >
            <Pin className="w-2.5 h-2.5" />
          </span>
        )}
      </div>

      {/* 中间两行：平台名 + 极简状态标 / 登录账号 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <h3 className="text-[15px] font-medium text-zinc-100 truncate">{entry.title}</h3>
          {entry.totpSecret && (
            <span className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 leading-none">
              2FA
            </span>
          )}
          {reminder.level === 'overdue' && (
            <span className="shrink-0 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[10px] text-rose-300 leading-none">
              超期
            </span>
          )}
          {reminder.level === 'soon' && (
            <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] text-amber-300 leading-none">
              临期
            </span>
          )}
        </div>
        <p className="text-xs font-mono text-zinc-500 truncate mt-0.5">
          {entry.username || entry.url || '点击查看详情'}
        </p>
      </div>

      {/* 右侧：一键复制密码 + 详情箭头 */}
      <div className="flex items-center gap-1.5 shrink-0">
        {entry.password && (
          <button
            type="button"
            onClick={handleQuickCopyPassword}
            title="一键复制密码"
            aria-label={`复制 ${entry.title} 密码`}
            className="w-9 h-9 rounded-xl bg-zinc-950/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-emerald-300 flex items-center justify-center transition cursor-pointer"
          >
            {copiedPwd ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        )}
        <ChevronRight className="w-4 h-4 text-zinc-600" />
      </div>
    </div>
  )
}
