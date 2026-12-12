import { useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckSquare,
  FileSpreadsheet,
  KeyRound,
  ShieldAlert,
  Square,
  Upload,
  X,
} from 'lucide-react'
import { CATEGORY_MAP, type VaultEntry } from '../types/vault'
import {
  materializeImportedEntries,
  previewCsvImport,
  type CsvImportPreview,
} from '../lib/csvImport'

interface ImportCsvModalProps {
  existingEntries: VaultEntry[]
  onClose: () => void
  onConfirmImport: (entries: VaultEntry[]) => Promise<void>
}

const SOURCE_LABELS = {
  chrome: 'Chrome / Edge 浏览器密码 CSV',
  bitwarden: 'Bitwarden 密码导出 CSV（支持自动导入 2FA）',
  generic: '通用表格 CSV',
} as const

export function ImportCsvModal({
  existingEntries,
  onClose,
  onConfirmImport,
}: ImportCsvModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState<CsvImportPreview | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null)
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = previewCsvImport(text, existingEntries)
      setPreview(parsed)
      setFileName(file.name)
      // 默认勾选全部非重复的新账号
      setSelectedIds(
        new Set(parsed.candidates.filter((c) => !c.isDuplicate).map((c) => c.tempId)),
      )
    } catch (err) {
      setPreview(null)
      setFileName('')
      setSelectedIds(new Set())
      setError(err instanceof Error ? err.message : '解析 CSV 文件失败')
    } finally {
      e.target.value = ''
    }
  }

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectOnlyNew = () => {
    if (!preview) return
    setSelectedIds(new Set(preview.candidates.filter((c) => !c.isDuplicate).map((c) => c.tempId)))
  }

  const selectAll = () => {
    if (!preview) return
    setSelectedIds(new Set(preview.candidates.map((c) => c.tempId)))
  }

  const handleConfirm = async () => {
    if (!preview || selectedIds.size === 0 || importing) return
    setError(null)
    setImporting(true)
    try {
      const chosen = preview.candidates.filter((c) => selectedIds.has(c.tempId))
      const entries = materializeImportedEntries(chosen)
      await onConfirmImport(entries)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '批量加密写入失败')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center modal-safe-overlay overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/70">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                批量导入 Chrome / Edge / Bitwarden 密码 CSV
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                全程纯浏览器本地解析与 AES-256 加密，明文 CSV 绝不上传任何服务器
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-xl border border-dashed border-zinc-700 hover:border-emerald-500/60 bg-zinc-950/60 px-4 py-6 text-center transition cursor-pointer group"
          >
            <Upload className="w-6 h-6 text-zinc-500 group-hover:text-emerald-400 mx-auto mb-2 transition" />
            {fileName ? (
              <div>
                <p className="text-xs font-mono text-emerald-300">{fileName}</p>
                <p className="text-[11px] text-zinc-500 mt-1">点击可重新选择其他 CSV 文件</p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-xs text-zinc-200 font-medium">
                  点击选择 Chrome / Edge / Bitwarden 导出的 .csv 文件
                </p>
                <p className="text-[11px] text-zinc-500">
                  Chrome 导出路径：设置 → Google 密码管理器 → 设置 → 导出密码
                </p>
              </div>
            )}
          </button>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              {/* 识别结果统计 */}
              <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-1">
                  <p className="text-emerald-300 font-medium">
                    已识别格式：{SOURCE_LABELS[preview.source]}
                  </p>
                  <p className="text-zinc-400">
                    共解析 <span className="font-mono text-zinc-200">{preview.candidates.length}</span>{' '}
                    条：新增{' '}
                    <span className="font-mono text-emerald-400">{preview.newCount}</span> 条 · 重复{' '}
                    <span className="font-mono text-amber-400">{preview.duplicateCount}</span> 条
                    {preview.skippedCount > 0 && (
                      <>
                        {' '}
                        · 已忽略空行/非登录项{' '}
                        <span className="font-mono text-zinc-300">{preview.skippedCount}</span> 条
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectOnlyNew}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                  >
                    仅选新增 ({preview.newCount})
                  </button>
                  <button
                    type="button"
                    onClick={selectAll}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-300 cursor-pointer"
                  >
                    全选 ({preview.candidates.length})
                  </button>
                </div>
              </div>

              {/* 待导入清单预览 */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 divide-y divide-zinc-800/80 max-h-64 overflow-y-auto">
                {preview.candidates.map((item) => {
                  const checked = selectedIds.has(item.tempId)
                  const cat = CATEGORY_MAP[item.category]
                  return (
                    <button
                      key={item.tempId}
                      type="button"
                      onClick={() => toggleItem(item.tempId)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-zinc-900/70 transition flex items-center gap-3 cursor-pointer"
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-zinc-600 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-medium text-zinc-100 truncate">
                            {item.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] border ${cat.badgeClass}`}
                          >
                            {cat.label}
                          </span>
                          {item.totpSecret && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono">
                              <KeyRound className="w-2.5 h-2.5" />
                              2FA
                            </span>
                          )}
                          {item.isDuplicate && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              {item.duplicateReason}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                          {item.username || '（无账号）'} {item.url ? `· ${item.url}` : ''}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* 安全提醒 */}
          <div className="rounded-xl bg-amber-500/8 border border-amber-500/25 p-3 text-[11px] text-amber-200/85 flex items-start gap-2 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>重要安全提醒：</strong>浏览器导出的 CSV 文件包含全部明文密码。批量导入成功后，请务必<strong>立刻永久删除</strong>电脑或手机上的明文 CSV 文件并清空系统回收站！
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!preview || selectedIds.size === 0 || importing}
              onClick={() => void handleConfirm()}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed"
            >
              {importing
                ? '正在加密写入保险箱...'
                : `确认加密导入已选 ${selectedIds.size} 条账号`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
