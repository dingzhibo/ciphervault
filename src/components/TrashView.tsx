import { useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { CATEGORY_MAP, type VaultEntry } from '../types/vault'
import { getTrashRemainingDays, TRASH_RETENTION_DAYS } from '../lib/vaultLifecycle'

interface TrashViewProps {
  trashEntries: VaultEntry[]
  onRestoreEntry: (id: string) => void
  onPermanentDeleteEntry: (id: string) => void
  onEmptyTrash: () => void
}

export function TrashView({
  trashEntries,
  onRestoreEntry,
  onPermanentDeleteEntry,
  onEmptyTrash,
}: TrashViewProps) {
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  if (trashEntries.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-14 text-center space-y-2">
        <Trash2 className="w-7 h-7 text-zinc-600 mx-auto" />
        <h2 className="text-sm font-semibold text-zinc-200">回收站是空的</h2>
        <p className="text-xs text-zinc-500">
          删除的账号会先在回收站保留 {TRASH_RETENTION_DAYS} 天，防止手滑误删导致丢失凭据。
        </p>
      </section>
    )
  }

  return (
    <section className="space-y-4 pb-10">
      <div className="rounded-2xl bg-zinc-900/75 border border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            回收站（共 {trashEntries.length} 条）
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            软删除的账号将保留 {TRASH_RETENTION_DAYS} 天后自动永久清理，期间可随时一键还原。
          </p>
        </div>

        {confirmEmpty ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmEmpty(false)}
              className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmEmpty(false)
                onEmptyTrash()
              }}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
            >
              确认永久清空 ({trashEntries.length})
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmEmpty(true)}
            className="shrink-0 px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-300 inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            清空回收站
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {trashEntries.map((entry) => {
          const cat = CATEGORY_MAP[entry.category] ?? CATEGORY_MAP.other
          const remainingDays = entry.deletedAt ? getTrashRemainingDays(entry.deletedAt) : 0
          return (
            <div
              key={entry.id}
              className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-zinc-200 truncate">
                    {entry.title}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] border ${cat.badgeClass}`}>
                    {cat.label}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/25">
                    剩余 {remainingDays} 天后清理
                  </span>
                </div>
                <p className="text-xs font-mono text-zinc-500 truncate">
                  {entry.username} · 删除于 {entry.deletedAt?.slice(0, 10)}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onRestoreEntry(entry.id)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-medium text-emerald-300 inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  恢复账号
                </button>

                {confirmDeleteId === entry.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null)
                      onPermanentDeleteEntry(entry.id)
                    }}
                    onMouseLeave={() => setConfirmDeleteId(null)}
                    className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    确认彻底删除
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(entry.id)}
                    className="px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-rose-500/15 border border-zinc-800 hover:border-rose-500/35 text-xs text-zinc-400 hover:text-rose-300 transition cursor-pointer"
                  >
                    彻底删除
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
