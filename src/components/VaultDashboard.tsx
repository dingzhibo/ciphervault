import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BellRing,
  Cloud,
  CloudAlert,
  CloudOff,
  Download,
  FileSpreadsheet,
  Fingerprint,
  LayoutGrid,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  ScanFace,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import {
  CATEGORIES,
  type CategoryId,
  type VaultEntry,
  type VaultPayload,
} from '../types/vault'
import type { CloudSyncStatus } from '../lib/cloudVault'
import {
  getReminderStatus,
  sortEntries,
  summarizeReminders,
} from '../lib/reminder'
import { aggregateBindings, splitActiveAndTrash } from '../lib/vaultLifecycle'
import { EntryCard } from './EntryCard'
import { BindingsView } from './BindingsView'
import { TrashView } from './TrashView'

interface VaultDashboardProps {
  payload: VaultPayload
  fingerprint: string | null
  remainingLockSeconds: number | null
  isCloudConfigured: boolean
  cloudUserEmail: string | null
  cloudRevision: number | null
  cloudSyncStatus: CloudSyncStatus
  syncErrorMessage: string | null
  conflictRemoteRevision: number | null
  biometricAvailable: boolean
  biometricEnabled: boolean
  onLock: () => void
  onOpenNewEntry: () => void
  onOpenImportCsv: () => void
  onEditEntry: (entry: VaultEntry) => void
  onDeleteEntry: (id: string) => void
  onRestoreEntry: (id: string) => void
  onPermanentDeleteEntry: (id: string) => void
  onEmptyTrash: () => void
  onTogglePin: (id: string) => void
  onCheckIn: (id: string) => void
  onOpenGenerator: () => void
  onOpenSettings: () => void
  onOpenCloudAuth: () => void
  onEnableBiometric: (onStage?: (stage: string) => void) => Promise<void>
  onPullCloudLatest: () => Promise<void>
  onForcePushCloud: () => Promise<void>
  onRetrySync: () => Promise<void>
  onExportBackup: () => Promise<void>
  onLoadDemoEntries: () => Promise<void>
  onCopyText: (value: string, label: string, isSecret?: boolean) => void
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function VaultDashboard({
  payload,
  fingerprint,
  remainingLockSeconds,
  isCloudConfigured,
  cloudUserEmail,
  cloudRevision,
  cloudSyncStatus,
  syncErrorMessage,
  conflictRemoteRevision,
  biometricAvailable,
  biometricEnabled,
  onLock,
  onOpenNewEntry,
  onOpenImportCsv,
  onEditEntry,
  onDeleteEntry,
  onRestoreEntry,
  onPermanentDeleteEntry,
  onEmptyTrash,
  onTogglePin,
  onCheckIn,
  onOpenGenerator,
  onOpenSettings,
  onOpenCloudAuth,
  onEnableBiometric,
  onPullCloudLatest,
  onForcePushCloud,
  onRetrySync,
  onExportBackup,
  onLoadDemoEntries,
  onCopyText,
}: VaultDashboardProps) {
  const [activeView, setActiveView] = useState<'cards' | 'bindings' | 'trash'>('cards')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<'all' | CategoryId>('all')
  const [onlyAttention, setOnlyAttention] = useState(false)
  const [biometricBannerDismissed, setBiometricBannerDismissed] = useState(false)
  const [enablingBiometric, setEnablingBiometric] = useState(false)
  const [biometricStage, setBiometricStage] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const { activeEntries, trashEntries } = useMemo(
    () => splitActiveAndTrash(payload.entries),
    [payload.entries],
  )
  const bindingGroupCount = useMemo(
    () => aggregateBindings(activeEntries).length,
    [activeEntries],
  )

  const handleQuickEnableBiometric = async () => {
    if (enablingBiometric) return
    setEnablingBiometric(true)
    setBiometricStage('正在唤醒系统指纹...')
    try {
      await onEnableBiometric((stage) => setBiometricStage(stage))
    } catch {
      // 错误提示由 App 全局 Toast 展示
    } finally {
      setEnablingBiometric(false)
      setBiometricStage(null)
    }
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const summary = useMemo(() => summarizeReminders(activeEntries), [activeEntries])

  const filteredEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const matched = activeEntries.filter((entry) => {
      if (activeCategory !== 'all' && entry.category !== activeCategory) {
        return false
      }
      if (onlyAttention) {
        const status = getReminderStatus(entry)
        if (status.level !== 'overdue' && status.level !== 'soon') {
          return false
        }
      }
      if (!query) return true
      const bindingMatch = (entry.bindings ?? []).some((b) =>
        b.value.toLowerCase().includes(query),
      )
      return (
        entry.title.toLowerCase().includes(query) ||
        entry.username.toLowerCase().includes(query) ||
        entry.url.toLowerCase().includes(query) ||
        entry.recoveryInfo.toLowerCase().includes(query) ||
        entry.notes.toLowerCase().includes(query) ||
        bindingMatch
      )
    })
    return sortEntries(matched)
  }, [activeEntries, searchQuery, activeCategory, onlyAttention])

  const backupHint = useMemo(() => {
    const last = payload.settings.lastExportedAt
    if (!last) {
      return { text: '尚未导出离线备份', needBackup: activeEntries.length > 0 }
    }
    const days = Math.floor((Date.now() - new Date(last).getTime()) / (24 * 60 * 60 * 1000))
    if (days >= 7) {
      return { text: `距上次导出已 ${days} 天`, needBackup: true }
    }
    return { text: days === 0 ? '今日已导出加密备份' : `${days} 天前已备份`, needBackup: false }
  }, [payload.settings.lastExportedAt, activeEntries.length])

  return (
    <div className="min-h-screen bg-[#09090B] bg-geek-grid flex flex-col">
      {/* 顶部毛玻璃导航栏 */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090B]/80 backdrop-blur-xl safe-pt">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm sm:text-base tracking-tight text-zinc-100">
                  CipherVault
                </span>
                <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono text-emerald-400">
                  <Fingerprint className="w-3 h-3" />
                  {fingerprint ?? 'READY'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 hidden sm:block truncate">
                {cloudUserEmail ? `云端同步 · ${cloudUserEmail}` : '本地零知识加密 · AES-256-GCM 已解锁'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* 云同步状态胶囊 */}
            {cloudUserEmail ? (
              <button
                type="button"
                onClick={() => void onPullCloudLatest()}
                disabled={cloudSyncStatus === 'syncing'}
                title="点击从云端检查并拉取最新版本"
                className={`px-2.5 py-2 rounded-xl border text-xs inline-flex items-center gap-1.5 transition cursor-pointer ${
                  cloudSyncStatus === 'conflict' || cloudSyncStatus === 'error'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : cloudSyncStatus === 'syncing'
                      ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                      : 'bg-emerald-500/10 hover:bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {cloudSyncStatus === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : cloudSyncStatus === 'conflict' || cloudSyncStatus === 'error' ? (
                  <CloudAlert className="w-3.5 h-3.5" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline font-mono">
                  {cloudSyncStatus === 'syncing'
                    ? '同步中'
                    : cloudSyncStatus === 'conflict'
                      ? '版本冲突'
                      : cloudSyncStatus === 'error'
                        ? '同步异常'
                        : `已同步 v${cloudRevision ?? 1}`}
                </span>
              </button>
            ) : isCloudConfigured ? (
              <button
                type="button"
                onClick={onOpenCloudAuth}
                className="px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-emerald-300 inline-flex items-center gap-1.5 transition cursor-pointer"
                title="登录 Supabase 开启跨设备加密同步"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">连接云同步</span>
              </button>
            ) : (
              <span
                className="hidden lg:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-zinc-900/70 border border-zinc-800 text-[11px] font-mono text-zinc-500"
                title="未配置 Supabase 环境变量，当前运行于本地离线模式"
              >
                <CloudOff className="w-3.5 h-3.5" />
                LOCAL
              </span>
            )}

            <button
              type="button"
              onClick={onOpenGenerator}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer"
              title="随机强密码生成器"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">密码生成</span>
            </button>
            <button
              type="button"
              onClick={() => void onExportBackup()}
              className={`px-3 py-2 rounded-xl border text-xs inline-flex items-center gap-1.5 transition cursor-pointer ${
                backupHint.needBackup
                  ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/35 text-amber-300'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-200'
              }`}
              title="导出 .vault.json 密文备份"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">导出备份</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-zinc-100 transition cursor-pointer"
              title="安全与云同步设置"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onLock}
              className="px-3 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
              title="立即清空内存并锁定保险箱"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>锁定</span>
              {remainingLockSeconds !== null && (
                <span className="hidden md:inline font-mono text-[11px] text-zinc-600">
                  {formatCountdown(remainingLockSeconds)}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* 快捷开启指纹 / 面容一键解锁引导条（仅设备支持且未开启时展示，可一键关闭） */}
        {biometricAvailable && !biometricEnabled && !biometricBannerDismissed && (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-emerald-200">
              <ScanFace className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                检测到当前设备支持<strong className="text-emerald-300">指纹 / 面容一键解锁</strong>
                （WebAuthn PRF 硬件加密），开启后下次进保险箱无需再手敲主密码。
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={enablingBiometric}
                onClick={() => void handleQuickEnableBiometric()}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 text-zinc-950 text-xs font-semibold transition cursor-pointer"
              >
                {enablingBiometric ? (biometricStage ?? '等待系统验证...') : '立即开启'}
              </button>
              <button
                type="button"
                onClick={() => setBiometricBannerDismissed(true)}
                aria-label="暂不提示"
                className="p-1.5 rounded-lg text-emerald-300/70 hover:text-emerald-200 hover:bg-emerald-500/15 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 多端乐观锁冲突解决条 */}
        {cloudSyncStatus === 'conflict' && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-500/40 px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-200">
              <CloudAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-amber-300">
                  检测到多端同步冲突（本机基于 v{cloudRevision ?? '?'}，云端最新为 v
                  {conflictRemoteRevision ?? '?'}）
                </p>
                <p className="text-xs text-amber-200/80 mt-0.5">
                  另一台设备已更新过云端数据，系统已自动阻止静默覆盖。请选择处理方式：
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void onPullCloudLatest()}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition cursor-pointer"
              >
                拉取云端最新版（推荐）
              </button>
              <button
                type="button"
                onClick={() => void onForcePushCloud()}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-medium transition cursor-pointer"
              >
                用当前本机覆盖云端
              </button>
            </div>
          </div>
        )}

        {/* 云端同步异常重试条 */}
        {cloudSyncStatus === 'error' && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>
                本次改动已保存在当前设备内存中，但写入云端失败：{syncErrorMessage ?? '网络或数据库暂不可用'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void onRetrySync()}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-medium text-rose-200 transition cursor-pointer"
            >
              立即重试同步
            </button>
          </div>
        )}

        {/* 概览仪表盘卡片 */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
              VAULT ENTRIES
            </span>
            <p className="text-2xl font-semibold font-mono text-zinc-100 mt-1">{summary.total}</p>
            <p className="text-xs text-zinc-500 mt-1">已加密保存的账号</p>
          </div>

          <button
            type="button"
            onClick={() => setOnlyAttention((prev) => !prev)}
            className={`text-left rounded-2xl border p-4 transition cursor-pointer ${
              summary.overdueCount > 0
                ? 'bg-rose-500/8 border-rose-500/35 hover:border-rose-400/60'
                : summary.soonCount > 0
                  ? 'bg-amber-500/8 border-amber-500/35 hover:border-amber-400/60'
                  : 'bg-zinc-900/70 border-zinc-800/90 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                LOGIN REMINDERS
              </span>
              <BellRing
                className={`w-4 h-4 ${
                  summary.overdueCount > 0
                    ? 'text-rose-400'
                    : summary.soonCount > 0
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              />
            </div>
            <p className="text-2xl font-semibold font-mono text-zinc-100 mt-1">
              {summary.attentionCount}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              {summary.overdueCount > 0
                ? `${summary.overdueCount} 个已超期 · 点击筛选`
                : summary.soonCount > 0
                  ? `${summary.soonCount} 个临近打卡周期`
                  : '全部处于活跃状态'}
            </p>
          </button>

          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
              SYNC MODE
            </span>
            <p className="text-base sm:text-lg font-semibold font-mono text-emerald-400 mt-1.5">
              {cloudUserEmail ? `CLOUD v${cloudRevision ?? 1}` : 'LOCAL ONLY'}
            </p>
            <p className="text-xs text-zinc-500 mt-1.5">
              {cloudUserEmail ? 'Supabase 密文自动同步' : 'AES-256-GCM 本地零知识'}
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
              BACKUP HEALTH
            </span>
            <p
              className={`text-sm sm:text-base font-medium mt-2 ${
                backupHint.needBackup ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {backupHint.text}
            </p>
            <p className="text-xs text-zinc-500 mt-1">建议定期导出离线密文双保险</p>
          </div>
        </section>

        {/* 防回收/防遗忘置顶预警条 */}
        {summary.overdueCount > 0 && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                有 <strong className="font-mono text-rose-300">{summary.overdueCount}</strong>{' '}
                个账号已超过设定的防遗忘周期未登录，建议抽空登录一次并点击「已登录打卡」以防忘密或账号被回收。
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOnlyAttention((prev) => !prev)}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-medium text-rose-200 transition cursor-pointer"
            >
              {onlyAttention ? '显示全部账号' : '只看需打卡账号'}
            </button>
          </div>
        )}

        {/* 视图切换标签：账号卡片 / 绑定反查 / 30 天回收站 */}
        <section className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center rounded-xl bg-zinc-900/90 border border-zinc-800 p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveView('cards')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeView === 'cards'
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              账号卡片
              <span className="font-mono text-[11px] text-zinc-500">{activeEntries.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('bindings')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeView === 'bindings'
                  ? 'bg-zinc-800 text-emerald-300 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              绑定反查
              {bindingGroupCount > 0 && (
                <span className="font-mono text-[11px] text-emerald-400/80">
                  {bindingGroupCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('trash')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeView === 'trash'
                  ? 'bg-zinc-800 text-amber-300 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              回收站
              {trashEntries.length > 0 && (
                <span className="font-mono text-[11px] text-amber-400">
                  {trashEntries.length}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenImportCsv}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer"
              title="批量导入 Chrome / Edge / Bitwarden 导出的 CSV 密码"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              导入 CSV
            </button>
            <button
              type="button"
              onClick={onOpenNewEntry}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-[0_0_24px_rgba(16,185,129,0.2)] transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              新增账号
            </button>
          </div>
        </section>

        {activeView === 'bindings' ? (
          <BindingsView
            activeEntries={activeEntries}
            onEditEntry={onEditEntry}
            onCopyText={onCopyText}
            onSwitchToCards={() => setActiveView('cards')}
          />
        ) : activeView === 'trash' ? (
          <TrashView
            trashEntries={trashEntries}
            onRestoreEntry={onRestoreEntry}
            onPermanentDeleteEntry={onPermanentDeleteEntry}
            onEmptyTrash={onEmptyTrash}
          />
        ) : (
          <>
            {/* 搜索 + 分类筛选工具栏 */}
            <section className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索平台名、账号、辅助邮箱、绑定手机尾号或备注...（按 / 快捷聚焦）"
                  className="w-full rounded-xl bg-zinc-900/90 border border-zinc-800 focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/15 pl-10 pr-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition"
                />
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 border ${
                    activeCategory === 'all'
                      ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                      : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  全部 ({activeEntries.length})
                </button>
                {CATEGORIES.map((cat) => {
                  const count = activeEntries.filter((e) => e.category === cat.id).length
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 border inline-flex items-center gap-1.5 ${
                        activeCategory === cat.id
                          ? 'bg-zinc-800 text-zinc-100 border-zinc-600'
                          : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${cat.dotClass}`} />
                      {cat.label}
                      {count > 0 && <span className="font-mono text-zinc-500">{count}</span>}
                    </button>
                  )
                })}

                <button
                  type="button"
                  onClick={() => setOnlyAttention((prev) => !prev)}
                  className={`ml-auto px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 border ${
                    onlyAttention
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  仅看需登录提醒
                </button>
              </div>
            </section>

            {/* 账号卡片列表 / 空态 */}
            {activeEntries.length === 0 ? (
              <section className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-14 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-6 h-6 text-emerald-400" />
                </div>
                <div className="max-w-md mx-auto space-y-1.5">
                  <h2 className="text-base font-semibold text-zinc-100">你的加密保险箱已就绪</h2>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                    把容易忘的 Google、QQ、GitHub 账号和 2FA 密钥录进来，或者直接导入 Chrome / Bitwarden 导出的 CSV 密码文件。
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onOpenNewEntry}
                    className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    录入第一个真实账号
                  </button>
                  <button
                    type="button"
                    onClick={onOpenImportCsv}
                    className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-medium text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                    批量导入 Chrome CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => void onLoadDemoEntries()}
                    className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-medium text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Wand2 className="w-4 h-4 text-emerald-400" />
                    填入示例体验数据
                  </button>
                </div>
              </section>
            ) : filteredEntries.length === 0 ? (
              <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-12 text-center space-y-2">
                <p className="text-sm text-zinc-300">没有匹配当前筛选条件的账号</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setActiveCategory('all')
                    setOnlyAttention(false)
                  }}
                  className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  重置搜索与筛选条件
                </button>
              </section>
            ) : (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-10">
                {filteredEntries.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    onEdit={onEditEntry}
                    onDelete={onDeleteEntry}
                    onTogglePin={onTogglePin}
                    onCheckIn={onCheckIn}
                    onCopyText={onCopyText}
                  />
                ))}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
