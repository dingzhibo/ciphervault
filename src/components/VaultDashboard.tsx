import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BellRing,
  Cloud,
  CloudAlert,
  FileSpreadsheet,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react'
import {
  CATEGORIES,
  type CategoryId,
  type EncryptedVaultEnvelope,
  type VaultEntry,
  type VaultPayload,
} from '../types/vault'
import type { CloudSyncStatus } from '../lib/cloudVault'
import type { BiometricStatusInfo } from '../lib/biometric'
import type { PinBindingRecord } from '../lib/pinUnlock'
import {
  getReminderStatus,
  sortEntries,
  summarizeReminders,
} from '../lib/reminder'
import { splitActiveAndTrash } from '../lib/vaultLifecycle'
import { checkForAppUpdate, type AppUpdateCheckResult } from '../lib/appUpdate'
import { EntryCard } from './EntryCard'
import { EntryDetailSheet } from './EntryDetailSheet'
import { BindingsView } from './BindingsView'
import { GeneratorView } from './GeneratorView'
import { SettingsView } from './SettingsView'

type AppTab = 'vault' | 'bindings' | 'generator' | 'me'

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
  biometricBinding: BiometricStatusInfo | null
  pinBinding: PinBindingRecord | null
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
  onOpenCloudAuth: () => void
  onCloudSignOut: () => Promise<void>
  onEnableBiometric: (onStage?: (stage: string) => void) => Promise<void>
  onDisableBiometric: () => void
  onEnablePin: (pin: string) => Promise<void>
  onDisablePin: () => void
  onToggleNativeReminders: (enabled: boolean) => Promise<void>
  onUpdateAutoLock: (minutes: number) => Promise<void>
  onPullCloudLatest: () => Promise<void>
  onForcePushCloud: () => Promise<void>
  onRetrySync: () => Promise<void>
  onExportBackup: () => Promise<void>
  onImportBackup: (envelope: EncryptedVaultEnvelope, password: string) => Promise<void>
  onChangeMasterPassword: (currentPassword: string, nextPassword: string) => Promise<void>
  onResetVault: () => Promise<void>
  onLoadDemoEntries: () => Promise<void>
  onCopyText: (value: string, label: string, isSecret?: boolean) => void
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const TAB_TITLES: Record<AppTab, string> = {
  vault: '密码库',
  bindings: '关联反查',
  generator: '密码生成',
  me: '我的',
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
  biometricBinding,
  pinBinding,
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
  onOpenCloudAuth,
  onCloudSignOut,
  onEnableBiometric,
  onDisableBiometric,
  onEnablePin,
  onDisablePin,
  onToggleNativeReminders,
  onUpdateAutoLock,
  onPullCloudLatest,
  onForcePushCloud,
  onRetrySync,
  onExportBackup,
  onImportBackup,
  onChangeMasterPassword,
  onResetVault,
  onLoadDemoEntries,
  onCopyText,
}: VaultDashboardProps) {
  const [activeTab, setActiveTab] = useState<AppTab>('vault')
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<'all' | CategoryId>('all')
  const [onlyAttention, setOnlyAttention] = useState(false)
  const [biometricBannerDismissed, setBiometricBannerDismissed] = useState(false)
  const [enablingBiometric, setEnablingBiometric] = useState(false)
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateCheckResult | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  // 解锁后静默检测一次新版本（走无限制静态 version.json，失败静默忽略不打扰）
  useEffect(() => {
    let active = true
    void checkForAppUpdate()
      .then((res) => {
        if (active) setAvailableUpdate(res)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const { activeEntries, trashEntries } = useMemo(
    () => splitActiveAndTrash(payload.entries),
    [payload.entries],
  )

  const selectedEntry = useMemo(
    () => activeEntries.find((e) => e.id === selectedEntryId) ?? null,
    [activeEntries, selectedEntryId],
  )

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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        activeTab === 'vault' &&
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
  }, [activeTab])

  const handleQuickEnableBiometric = async () => {
    if (enablingBiometric) return
    setEnablingBiometric(true)
    try {
      await onEnableBiometric()
    } catch {
      // 错误提示由 App 全局 Toast 展示
    } finally {
      setEnablingBiometric(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#09090B] flex flex-col">
      {/* 极简原生顶部栏：左侧页标题 + 云同步状态点，右侧仅保留单行锁定按钮 */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/70 bg-[#09090B]/90 backdrop-blur-xl safe-pt">
        <div className="max-w-2xl mx-auto px-4 h-13 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-zinc-100 whitespace-nowrap">
              {TAB_TITLES[activeTab]}
            </h1>
            {activeTab === 'vault' && activeEntries.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-400 shrink-0">
                {activeEntries.length}
              </span>
            )}

            {/* 极简云同步小胶囊（绝不遮挡标题） */}
            {cloudUserEmail && (
              <button
                type="button"
                onClick={() => void onPullCloudLatest()}
                disabled={cloudSyncStatus === 'syncing'}
                title="点击同步云端最新版本"
                className={`h-7 px-2 rounded-full border text-[11px] font-mono inline-flex items-center gap-1 shrink-0 transition cursor-pointer ${
                  cloudSyncStatus === 'conflict' || cloudSyncStatus === 'error'
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                    : cloudSyncStatus === 'syncing'
                      ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                }`}
              >
                {cloudSyncStatus === 'syncing' ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : cloudSyncStatus === 'conflict' || cloudSyncStatus === 'error' ? (
                  <CloudAlert className="w-3 h-3" />
                ) : (
                  <Cloud className="w-3 h-3" />
                )}
                <span>v{cloudRevision ?? 1}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onLock}
            className="h-8 px-3 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
            title="立即清空内存并锁定保险箱"
          >
            <Lock className="w-3.5 h-3.5 text-emerald-400" />
            <span>锁定</span>
            {remainingLockSeconds !== null && (
              <span className="hidden sm:inline font-mono text-[11px] text-zinc-500">
                {formatCountdown(remainingLockSeconds)}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* 主内容区：底部留足 96px 空间避开 Tab 栏与悬浮按钮 */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 pt-3.5 pb-28 space-y-3.5">
        {/* 同步冲突提示（仅冲突时出现） */}
        {cloudSyncStatus === 'conflict' && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-500/40 px-3.5 py-3 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-amber-200">
              <CloudAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                多端版本冲突（本机 v{cloudRevision ?? '?'}，云端 v{conflictRemoteRevision ?? '?'}），请选择处理：
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void onPullCloudLatest()}
                className="flex-1 py-1.5 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold cursor-pointer"
              >
                拉取云端新版
              </button>
              <button
                type="button"
                onClick={() => void onForcePushCloud()}
                className="flex-1 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs cursor-pointer"
              >
                保留本机覆盖
              </button>
            </div>
          </div>
        )}

        {/* 同步错误提示（仅失败时出现） */}
        {cloudSyncStatus === 'error' && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-rose-200">
            <span className="truncate">
              云端写入失败：{syncErrorMessage ?? '网络异常'}
            </span>
            <button
              type="button"
              onClick={() => void onRetrySync()}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 font-medium cursor-pointer"
            >
              重试
            </button>
          </div>
        )}

        {/* Tab 1：密码库（打开即搜、即看、一键复制） */}
        {activeTab === 'vault' && (
          <>
            {/* 紧凑指纹开启提示（仅支持且未开启时展示 1 行，可关） */}
            {biometricAvailable && !biometricBinding && !biometricBannerDismissed && (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-emerald-200 min-w-0">
                  <ScanFace className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="truncate">支持指纹 / 面容一键秒开</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={enablingBiometric}
                    onClick={() => void handleQuickEnableBiometric()}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-semibold cursor-pointer"
                  >
                    {enablingBiometric ? '验证中' : '开启'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBiometricBannerDismissed(true)}
                    aria-label="关闭提示"
                    className="p-1 text-emerald-300/70 hover:text-emerald-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* 紧凑超期提醒条（仅存在超期账号时出现） */}
            {summary.overdueCount > 0 && (
              <button
                type="button"
                onClick={() => setOnlyAttention((prev) => !prev)}
                className="w-full rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-rose-200 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="truncate">
                    {summary.overdueCount} 个账号超期未打卡，点击快速筛选
                  </span>
                </span>
                <span className="shrink-0 font-medium text-rose-300">
                  {onlyAttention ? '显示全部' : '查看'}
                </span>
              </button>
            )}

            {/* 圆角搜索框 */}
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索平台、账号、手机或邮箱..."
                className="w-full rounded-2xl bg-zinc-900/90 border border-zinc-800/90 focus:border-emerald-500/70 pl-10 pr-9 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清空搜索"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* 单行横向分类胶囊（隐藏滚动条） */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveCategory('all')
                  setOnlyAttention(false)
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer shrink-0 border ${
                  activeCategory === 'all' && !onlyAttention
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                    : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                }`}
              >
                全部
              </button>

              {summary.attentionCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyAttention((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer shrink-0 border inline-flex items-center gap-1 ${
                    onlyAttention
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/45'
                      : 'bg-zinc-900/70 text-amber-400/90 border-zinc-800'
                  }`}
                >
                  <BellRing className="w-3 h-3" />
                  需打卡 {summary.attentionCount}
                </button>
              )}

              {CATEGORIES.map((cat) => {
                const count = activeEntries.filter((e) => e.category === cat.id).length
                const active = activeCategory === cat.id && !onlyAttention
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setOnlyAttention(false)
                      setActiveCategory(cat.id)
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer shrink-0 border inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-zinc-800 text-zinc-100 border-zinc-600'
                        : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${cat.dotClass}`} />
                    {cat.label}
                    {count > 0 && <span className="font-mono text-[11px] opacity-60">{count}</span>}
                  </button>
                )
              })}
            </div>

            {/* 紧凑账号列表 / 空态 */}
            {activeEntries.length === 0 ? (
              <section className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-5 py-12 text-center space-y-4 mt-2">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-6 h-6 text-emerald-400" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-zinc-100">保险箱还是空的</h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    录入第一个账号密码或 2FA 密钥，也可以一键导入 Chrome / Bitwarden CSV。
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onOpenNewEntry}
                    className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    新增账号
                  </button>
                  <button
                    type="button"
                    onClick={onOpenImportCsv}
                    className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                    导入 CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => void onLoadDemoEntries()}
                    className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
                    示例数据
                  </button>
                </div>
              </section>
            ) : filteredEntries.length === 0 ? (
              <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 px-5 py-10 text-center space-y-2">
                <p className="text-sm text-zinc-400">没有匹配的账号</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setActiveCategory('all')
                    setOnlyAttention(false)
                  }}
                  className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  重置筛选
                </button>
              </section>
            ) : (
              <section className="rounded-2xl bg-zinc-900/75 border border-zinc-800/90 divide-y divide-zinc-800/60 overflow-hidden">
                {filteredEntries.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    onSelect={(item) => setSelectedEntryId(item.id)}
                    onCopyText={onCopyText}
                  />
                ))}
              </section>
            )}
          </>
        )}

        {/* Tab 2：绑定反查 */}
        {activeTab === 'bindings' && (
          <BindingsView
            activeEntries={activeEntries}
            onEditEntry={(entry) => setSelectedEntryId(entry.id)}
            onCopyText={onCopyText}
            onSwitchToCards={() => setActiveTab('vault')}
          />
        )}

        {/* Tab 3：强密码生成器 */}
        {activeTab === 'generator' && <GeneratorView onCopyText={onCopyText} />}

        {/* Tab 4：我的（原生分组设置页） */}
        {activeTab === 'me' && (
          <SettingsView
            settings={payload.settings}
            fingerprint={fingerprint}
            trashEntries={trashEntries}
            availableUpdate={availableUpdate}
            onUpdateResultChange={setAvailableUpdate}
            isCloudConfigured={isCloudConfigured}
            cloudUserEmail={cloudUserEmail}
            cloudRevision={cloudRevision}
            biometricAvailable={biometricAvailable}
            biometricBinding={biometricBinding}
            pinBinding={pinBinding}
            onOpenCloudAuth={onOpenCloudAuth}
            onCloudSignOut={onCloudSignOut}
            onPullCloudLatest={onPullCloudLatest}
            onOpenImportCsv={onOpenImportCsv}
            onRestoreEntry={onRestoreEntry}
            onPermanentDeleteEntry={onPermanentDeleteEntry}
            onEmptyTrash={onEmptyTrash}
            onEnableBiometric={onEnableBiometric}
            onDisableBiometric={onDisableBiometric}
            onEnablePin={onEnablePin}
            onDisablePin={onDisablePin}
            onToggleNativeReminders={onToggleNativeReminders}
            onUpdateAutoLock={onUpdateAutoLock}
            onExportBackup={onExportBackup}
            onImportBackup={onImportBackup}
            onChangeMasterPassword={onChangeMasterPassword}
            onResetVault={onResetVault}
          />
        )}
      </main>

      {/* 右下角原生悬浮新增按钮（FAB，仅密码库非空时展示） */}
      {activeTab === 'vault' && activeEntries.length > 0 && (
        <button
          type="button"
          onClick={onOpenNewEntry}
          aria-label="新增账号"
          title="新增账号"
          className="fixed bottom-24 right-5 z-30 w-14 h-14 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-zinc-950 shadow-[0_8px_28px_rgba(16,185,129,0.4)] flex items-center justify-center transition cursor-pointer"
        >
          <Plus className="w-6 h-6 stroke-[2.5]" />
        </button>
      )}

      {/* 原生底部 4 Tab 导航栏 */}
      <nav
        aria-label="主导航"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-zinc-800/80 bg-[#09090B]/92 backdrop-blur-xl safe-pb"
      >
        <div className="max-w-2xl mx-auto grid grid-cols-4 h-16">
          {(
            [
              { id: 'vault' as const, label: '密码库', icon: ShieldCheck },
              { id: 'bindings' as const, label: '关联', icon: Link2 },
              { id: 'generator' as const, label: '生成器', icon: Sparkles },
              { id: 'me' as const, label: '我的', icon: SlidersHorizontal },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            const showDot = tab.id === 'me' && Boolean(availableUpdate?.hasUpdate)
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  active ? 'text-emerald-400' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <span className="relative">
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.2]' : 'stroke-[1.8]'}`} />
                  {showDot && (
                    <span
                      aria-label="发现新版本"
                      className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#09090B]"
                    />
                  )}
                </span>
                <span className="text-[11px] font-medium leading-none">{tab.label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* 账号详情底部抽屉 */}
      {selectedEntry && (
        <EntryDetailSheet
          entry={selectedEntry}
          onClose={() => setSelectedEntryId(null)}
          onEdit={onEditEntry}
          onDelete={onDeleteEntry}
          onTogglePin={onTogglePin}
          onCheckIn={onCheckIn}
          onCopyText={onCopyText}
        />
      )}
    </div>
  )
}
