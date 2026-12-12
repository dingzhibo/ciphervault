import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Grid3x3,
  KeyRound,
  LogOut,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  Smartphone,
  Timer,
  Trash2,
} from 'lucide-react'
import {
  AUTO_LOCK_OPTIONS,
  type EncryptedVaultEnvelope,
  type VaultEntry,
  type VaultSettings,
} from '../types/vault'
import {
  isNativeAndroidBiometricRuntime,
  type BiometricStatusInfo,
} from '../lib/biometric'
import type { PinBindingRecord } from '../lib/pinUnlock'
import {
  APP_VERSION,
  BUILD_COMMIT,
  cancelAppUpdateDownload,
  checkForAppUpdate,
  downloadAndInstallUpdate,
  formatBytes,
  installDownloadedApk,
  isNativeAppUpdaterAvailable,
  openInstallPermissionSettings,
  RELEASE_PAGE_URL,
  type AppUpdateCheckResult,
  type NativeUpdateDownloadProgress,
} from '../lib/appUpdate'
import { isNativeReminderSupported } from '../lib/localNotify'
import { parseVaultBackupText } from '../lib/storage'
import { PinPad } from './PinPad'
import { TrashView } from './TrashView'

type SettingsSection =
  | null
  | 'unlock'
  | 'autolock'
  | 'password'
  | 'backup'
  | 'trash'
  | 'about'
  | 'danger'

export interface SettingsViewProps {
  settings: VaultSettings
  fingerprint: string | null
  trashEntries: VaultEntry[]
  availableUpdate: AppUpdateCheckResult | null
  onUpdateResultChange?: (result: AppUpdateCheckResult) => void
  isCloudConfigured: boolean
  cloudUserEmail: string | null
  cloudRevision: number | null
  biometricAvailable: boolean
  biometricBinding: BiometricStatusInfo | null
  pinBinding: PinBindingRecord | null
  onOpenCloudAuth: () => void
  onCloudSignOut: () => Promise<void>
  onPullCloudLatest: () => Promise<void>
  onOpenImportCsv: () => void
  onRestoreEntry: (id: string) => void
  onPermanentDeleteEntry: (id: string) => void
  onEmptyTrash: () => void
  onEnableBiometric: (onStage?: (stage: string) => void) => Promise<void>
  onDisableBiometric: () => void
  onEnablePin: (pin: string) => Promise<void>
  onDisablePin: () => void
  onToggleNativeReminders: (enabled: boolean) => Promise<void>
  onUpdateAutoLock: (minutes: number) => Promise<void>
  onExportBackup: () => Promise<void>
  onImportBackup: (envelope: EncryptedVaultEnvelope, password: string) => Promise<void>
  onChangeMasterPassword: (currentPassword: string, nextPassword: string) => Promise<void>
  onResetVault: () => Promise<void>
}

export function SettingsView({
  settings,
  fingerprint,
  trashEntries,
  availableUpdate,
  onUpdateResultChange,
  isCloudConfigured,
  cloudUserEmail,
  cloudRevision,
  biometricAvailable,
  biometricBinding,
  pinBinding,
  onOpenCloudAuth,
  onCloudSignOut,
  onPullCloudLatest,
  onOpenImportCsv,
  onRestoreEntry,
  onPermanentDeleteEntry,
  onEmptyTrash,
  onEnableBiometric,
  onDisableBiometric,
  onEnablePin,
  onDisablePin,
  onToggleNativeReminders,
  onUpdateAutoLock,
  onExportBackup,
  onImportBackup,
  onChangeMasterPassword,
  onResetVault,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [biometricBusy, setBiometricBusy] = useState(false)
  const [biometricStage, setBiometricStage] = useState<string | null>(null)
  const [biometricError, setBiometricError] = useState<string | null>(null)
  const [biometricSuccess, setBiometricSuccess] = useState<string | null>(null)

  const [pinWizardStep, setPinWizardStep] = useState<'idle' | 'first' | 'confirm'>('idle')
  const [pinDraftFirst, setPinDraftFirst] = useState('')
  const [pinDraftInput, setPinDraftInput] = useState('')
  const [pinBusy, setPinBusy] = useState(false)
  const [pinError, setPinError] = useState<string | null>(null)
  const [pinSuccess, setPinSuccess] = useState<string | null>(null)

  const [importEnvelope, setImportEnvelope] = useState<EncryptedVaultEnvelope | null>(null)
  const [importFileName, setImportFileName] = useState('')
  const [importPassword, setImportPassword] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [importBusy, setImportBusy] = useState(false)

  const [currentPwd, setCurrentPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [confirmNewPwd, setConfirmNewPwd] = useState('')
  const [pwdError, setPwdError] = useState<string | null>(null)
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null)
  const [pwdBusy, setPwdBusy] = useState(false)

  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [resetBusy, setResetBusy] = useState(false)

  const [updateChecking, setUpdateChecking] = useState(false)
  const [updateResult, setUpdateResult] = useState<AppUpdateCheckResult | null>(availableUpdate)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [downloadingApk, setDownloadingApk] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState<NativeUpdateDownloadProgress | null>(null)
  const [downloadedFileName, setDownloadedFileName] = useState<string | null>(null)
  const [installState, setInstallState] = useState<'idle' | 'permission_required' | 'installing'>('idle')
  const [installError, setInstallError] = useState<string | null>(null)
  const [notifyBusy, setNotifyBusy] = useState(false)
  const [syncing, setSyncing] = useState(false)

  const nativeNotifySupported = isNativeReminderSupported()
  const nativeNotifyEnabled = settings.enableNativeReminders !== false
  const nativeUpdaterSupported = isNativeAppUpdaterAvailable()
  const effectiveUpdate = updateResult ?? availableUpdate

  const unlockSummary = (() => {
    const parts: string[] = []
    if (biometricBinding) parts.push('指纹')
    if (pinBinding) parts.push('PIN')
    return parts.length > 0 ? `${parts.join(' + ')} 已开` : '仅主密码'
  })()

  const autoLockLabel =
    AUTO_LOCK_OPTIONS.find((o) => o.value === settings.autoLockMinutes)?.label.replace(/（.*）/, '') ??
    `${settings.autoLockMinutes} 分钟`

  const backupSummary = settings.lastExportedAt
    ? `备份 ${settings.lastExportedAt.slice(5, 10)}`
    : '未备份'

  const handlePull = async () => {
    if (syncing) return
    setSyncing(true)
    try {
      await onPullCloudLatest()
    } finally {
      setSyncing(false)
    }
  }

  const handleEnableOrUpgradeBiometric = async () => {
    setBiometricError(null)
    setBiometricSuccess(null)
    setBiometricBusy(true)
    setBiometricStage('正在唤醒系统指纹...')
    try {
      await onEnableBiometric((stage) => setBiometricStage(stage))
      setBiometricSuccess('已开启指纹 / 面容一键解锁')
    } catch (err) {
      setBiometricError(err instanceof Error ? err.message : '开启指纹解锁失败')
    } finally {
      setBiometricBusy(false)
      setBiometricStage(null)
    }
  }

  const handleToggleBiometric = async () => {
    setBiometricError(null)
    setBiometricSuccess(null)
    if (biometricBinding) {
      onDisableBiometric()
      setBiometricSuccess('已关闭本机指纹绑定')
      return
    }
    await handleEnableOrUpgradeBiometric()
  }

  const startPinWizard = () => {
    setPinError(null)
    setPinSuccess(null)
    setPinDraftFirst('')
    setPinDraftInput('')
    setPinWizardStep('first')
  }

  const cancelPinWizard = () => {
    setPinWizardStep('idle')
    setPinDraftFirst('')
    setPinDraftInput('')
    setPinError(null)
  }

  const handlePinWizardComplete = async (entered: string) => {
    if (pinBusy) return
    setPinError(null)
    if (pinWizardStep === 'first') {
      setPinDraftFirst(entered)
      setPinDraftInput('')
      setPinWizardStep('confirm')
      return
    }
    if (pinWizardStep === 'confirm') {
      if (entered !== pinDraftFirst) {
        setPinError('两次 PIN 不一致，请重新输入')
        setPinDraftFirst('')
        setPinDraftInput('')
        setPinWizardStep('first')
        return
      }
      setPinBusy(true)
      try {
        await onEnablePin(entered)
        setPinWizardStep('idle')
        setPinDraftFirst('')
        setPinDraftInput('')
        setPinSuccess('已开启 6 位 PIN 快捷解锁')
      } catch (err) {
        setPinError(err instanceof Error ? err.message : '设置 PIN 失败')
        setPinDraftInput('')
      } finally {
        setPinBusy(false)
      }
    }
  }

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null)
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseVaultBackupText(text)
      setImportEnvelope(parsed)
      setImportFileName(file.name)
    } catch (err) {
      setImportEnvelope(null)
      setImportFileName('')
      setImportError(err instanceof Error ? err.message : '备份文件解析失败')
    } finally {
      e.target.value = ''
    }
  }

  const handleConfirmImport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!importEnvelope || importBusy) return
    setImportError(null)
    if (!importPassword) {
      setImportError('请输入备份文件主密码')
      return
    }
    setImportBusy(true)
    try {
      await onImportBackup(importEnvelope, importPassword)
      setImportEnvelope(null)
      setImportFileName('')
      setImportPassword('')
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入验证失败')
    } finally {
      setImportBusy(false)
    }
  }

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pwdBusy) return
    setPwdError(null)
    setPwdSuccess(null)
    if (!currentPwd) return setPwdError('请输入当前主密码')
    if (newPwd.length < 8) return setPwdError('新主密码长度至少 8 位')
    if (newPwd !== confirmNewPwd) return setPwdError('两次输入的新主密码不一致')

    setPwdBusy(true)
    try {
      await onChangeMasterPassword(currentPwd, newPwd)
      setCurrentPwd('')
      setNewPwd('')
      setConfirmNewPwd('')
      setPwdSuccess('主密码已更新并重新加密（如开启指纹/PIN，请前往「解锁方式」重新绑定）')
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : '修改主密码失败')
    } finally {
      setPwdBusy(false)
    }
  }

  const handleCheckUpdate = async () => {
    if (updateChecking) return
    setUpdateChecking(true)
    setUpdateError(null)
    setInstallError(null)
    try {
      const res = await checkForAppUpdate()
      setUpdateResult(res)
      onUpdateResultChange?.(res)
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : '检查更新失败')
    } finally {
      setUpdateChecking(false)
    }
  }

  const handleStartInAppUpdate = async (target: AppUpdateCheckResult) => {
    if (downloadingApk) return
    setInstallError(null)
    setInstallState('idle')
    setDownloadingApk(true)
    setDownloadProgress({ status: 'connecting', downloadedBytes: 0, totalBytes: -1, percent: 0 })
    try {
      const res = await downloadAndInstallUpdate(
        target.apkDownloadUrl,
        target.latestVersion ?? APP_VERSION,
        (prog) => setDownloadProgress(prog),
      )
      setDownloadedFileName(res.fileName)
      setInstallState(res.status)
    } catch (err) {
      const msg = err instanceof Error ? err.message : '下载更新包失败'
      if (!msg.includes('已取消')) {
        setInstallError(msg)
      }
    } finally {
      setDownloadingApk(false)
    }
  }

  const handleCancelInAppUpdate = async () => {
    await cancelAppUpdateDownload()
    setDownloadingApk(false)
    setDownloadProgress(null)
  }

  const handleTriggerCachedInstall = async () => {
    if (!downloadedFileName) return
    setInstallError(null)
    try {
      const res = await installDownloadedApk(downloadedFileName)
      setInstallState(res.status)
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : '调起安装失败，请重新下载')
    }
  }

  const handleToggleNotify = async () => {
    if (notifyBusy) return
    setNotifyBusy(true)
    try {
      await onToggleNativeReminders(!nativeNotifyEnabled)
    } finally {
      setNotifyBusy(false)
    }
  }

  const handleReset = async () => {
    if (deleteConfirmText !== 'DELETE' || resetBusy) return
    setResetBusy(true)
    try {
      await onResetVault()
    } finally {
      setResetBusy(false)
    }
  }

  // 二级子页头部返回条
  if (section !== null) {
    const titleMap: Record<Exclude<SettingsSection, null>, string> = {
      unlock: '解锁方式',
      autolock: '自动锁屏与通知',
      password: '修改主密码',
      backup: '导入与离线备份',
      trash: '回收站',
      about: '关于与检查更新',
      danger: '账号与数据管理',
    }

    return (
      <section className="space-y-4">
        <button
          type="button"
          onClick={() => {
            cancelPinWizard()
            setSection(null)
          }}
          className="inline-flex items-center gap-1 text-sm text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer -ml-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>返回「我的」</span>
          <span className="text-zinc-600 mx-1">/</span>
          <span className="text-zinc-200">{titleMap[section]}</span>
        </button>

        {/* 子页 1：解锁方式（指纹 + 6 位 PIN） */}
        {section === 'unlock' && (
          <div className="space-y-3.5">
            {/* 指纹 / 面容 */}
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ScanFace className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">指纹 / 面容解锁</h3>
                  </div>
                  <p className="text-xs text-zinc-400">
                    {biometricBinding
                      ? biometricBinding.engine === 'android-keystore'
                        ? '已启用安卓安全芯片指纹（0.1 秒离线秒开）'
                        : biometricBinding.fastUnlockReady
                          ? '已开启极速生物识别解锁'
                          : '已开启（可升级极速模式）'
                      : biometricAvailable
                        ? isNativeAndroidBiometricRuntime()
                          ? '使用安卓底层 BiometricPrompt，离线秒弹'
                          : '使用当前设备硬件认证器加密封装'
                        : '当前设备不支持生物识别'}
                  </p>
                </div>

                {biometricBinding ? (
                  <div className="flex items-center gap-2 shrink-0">
                    {!biometricBinding.fastUnlockReady && (
                      <button
                        type="button"
                        disabled={biometricBusy}
                        onClick={() => void handleEnableOrUpgradeBiometric()}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold cursor-pointer"
                      >
                        {biometricBusy ? (biometricStage ?? '升级中') : '升级极速'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={biometricBusy}
                      onClick={() => void handleToggleBiometric()}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300 cursor-pointer"
                    >
                      关闭
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!biometricAvailable || biometricBusy}
                    onClick={() => void handleToggleBiometric()}
                    className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold cursor-pointer"
                  >
                    {biometricBusy ? (biometricStage ?? '验证中') : '开启'}
                  </button>
                )}
              </div>
              {biometricError && <p className="text-xs text-rose-400">{biometricError}</p>}
              {biometricSuccess && <p className="text-xs text-emerald-400">{biometricSuccess}</p>}
            </div>

            {/* 6 位 PIN */}
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3">
              {pinWizardStep === 'idle' ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Grid3x3 className="w-4 h-4 text-emerald-400" />
                      <h3 className="text-sm font-semibold text-zinc-100">6 位数字 PIN</h3>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {pinBinding
                        ? '已开启本机快捷数字解锁（连续错 5 次自动销毁）'
                        : '可与指纹共存，单手 6 位数字 0 延迟秒进'}
                    </p>
                  </div>
                  {pinBinding ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={startPinWizard}
                        className="px-3 py-1.5 rounded-xl bg-zinc-800 text-xs text-zinc-200 cursor-pointer"
                      >
                        重设
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDisablePin()
                          setPinSuccess('已关闭本机 PIN 解锁')
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300 cursor-pointer"
                      >
                        关闭
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={startPinWizard}
                      className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold cursor-pointer"
                    >
                      设置 PIN
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-emerald-300">
                      {pinWizardStep === 'first'
                        ? '第 1 步：输入 6 位数字 PIN'
                        : '第 2 步：再次输入以确认'}
                    </p>
                    <button
                      type="button"
                      onClick={cancelPinWizard}
                      className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                  <PinPad
                    value={pinDraftInput}
                    disabled={pinBusy}
                    hasError={pinError !== null}
                    onChange={setPinDraftInput}
                    onComplete={(code) => void handlePinWizardComplete(code)}
                  />
                  {pinError && <p className="text-xs text-rose-400 text-center">{pinError}</p>}
                </div>
              )}
              {pinError && pinWizardStep === 'idle' && (
                <p className="text-xs text-rose-400">{pinError}</p>
              )}
              {pinSuccess && <p className="text-xs text-emerald-400">{pinSuccess}</p>}
            </div>
          </div>
        )}

        {/* 子页 2：自动锁屏与离线通知 */}
        {section === 'autolock' && (
          <div className="space-y-3.5">
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-zinc-100">无操作自动锁屏</h3>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {AUTO_LOCK_OPTIONS.map((opt) => {
                  const active = settings.autoLockMinutes === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => void onUpdateAutoLock(opt.value)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                          : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {nativeNotifySupported && (
              <button
                type="button"
                disabled={notifyBusy}
                onClick={() => void handleToggleNotify()}
                className="w-full rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-emerald-400" />
                    <span className="text-sm font-semibold text-zinc-100">离线防回收通知</span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    到期日上午 09:30 本地提醒登录打卡，仅显数量不泄露平台名
                  </p>
                </div>
                <span
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    nativeNotifyEnabled
                      ? 'bg-emerald-500 justify-end'
                      : 'bg-zinc-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow" />
                </span>
              </button>
            )}
          </div>
        )}

        {/* 子页 3：修改主密码 */}
        {section === 'password' && (
          <form
            onSubmit={handlePasswordChange}
            className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3"
          >
            <input
              type="password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              placeholder="当前主密码"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3.5 py-2.5 text-sm font-mono text-zinc-100 outline-none"
            />
            <input
              type="password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="新主密码（至少 8 位）"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3.5 py-2.5 text-sm font-mono text-zinc-100 outline-none"
            />
            <input
              type="password"
              value={confirmNewPwd}
              onChange={(e) => setConfirmNewPwd(e.target.value)}
              placeholder="确认新主密码"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3.5 py-2.5 text-sm font-mono text-zinc-100 outline-none"
            />
            {pwdError && <p className="text-xs text-rose-400">{pwdError}</p>}
            {pwdSuccess && <p className="text-xs text-emerald-400">{pwdSuccess}</p>}
            <button
              type="submit"
              disabled={pwdBusy}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 text-zinc-950 text-sm font-semibold transition cursor-pointer"
            >
              {pwdBusy ? '重新加密中...' : '更新主密码'}
            </button>
          </form>
        )}

        {/* 子页 4：导入与离线备份 */}
        {section === 'backup' && (
          <div className="space-y-3.5">
            {/* CSV 批量导入 */}
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-zinc-100">批量导入 CSV</h3>
                </div>
                <p className="text-xs text-zinc-400">支持 Chrome / Edge / Bitwarden 导出的 CSV</p>
              </div>
              <button
                type="button"
                onClick={onOpenImportCsv}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer"
              >
                导入 CSV
              </button>
            </div>

            {/* 密文导出 & 恢复 */}
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">导出加密备份</h3>
                  </div>
                  <p className="text-xs text-zinc-400">
                    {settings.lastExportedAt
                      ? `上次导出：${settings.lastExportedAt.slice(0, 10)}`
                      : '导出 AES-256 密文 .vault.json 作为离线双保险'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onExportBackup()}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold cursor-pointer"
                >
                  立即导出
                </button>
              </div>

              <div className="pt-3.5 border-t border-zinc-800/80 space-y-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.vault"
                  onChange={handleSelectBackupFile}
                  className="hidden"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-300">从 .vault.json 备份覆盖恢复</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    选择文件
                  </button>
                </div>

                {importEnvelope && (
                  <form
                    onSubmit={handleConfirmImport}
                    className="rounded-xl bg-zinc-950 border border-emerald-500/30 p-3 space-y-2.5"
                  >
                    <p className="text-xs text-emerald-300 font-mono truncate">{importFileName}</p>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={importPassword}
                        onChange={(e) => setImportPassword(e.target.value)}
                        placeholder="输入该备份文件的主密码"
                        className="flex-1 rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                      />
                      <button
                        type="submit"
                        disabled={importBusy}
                        className="px-3.5 py-2 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-semibold cursor-pointer"
                      >
                        {importBusy ? '恢复中' : '确认'}
                      </button>
                    </div>
                  </form>
                )}
                {importError && <p className="text-xs text-rose-400">{importError}</p>}
              </div>
            </div>
          </div>
        )}

        {/* 子页 5：30 天回收站 */}
        {section === 'trash' && (
          <TrashView
            trashEntries={trashEntries}
            onRestoreEntry={onRestoreEntry}
            onPermanentDeleteEntry={onPermanentDeleteEntry}
            onEmptyTrash={onEmptyTrash}
          />
        )}

        {/* 子页 6：关于与检查更新 */}
        {section === 'about' && (
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3.5">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-zinc-100">CipherVault</p>
              <p className="text-xs font-mono text-zinc-400">
                v{APP_VERSION} ({BUILD_COMMIT}) · 指纹 {fingerprint ?? 'N/A'}
              </p>
              <p className="text-[11px] text-zinc-500">
                PBKDF2-600K + AES-256-GCM 零知识加密 · MIT 开源
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={updateChecking}
                onClick={() => void handleCheckUpdate()}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
                {updateChecking ? '检查中...' : '检查新版 APK'}
              </button>
              <a
                href={RELEASE_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 inline-flex items-center gap-1"
              >
                Releases
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {updateError && (
              <p className="text-xs text-rose-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {updateError}
              </p>
            )}

            {effectiveUpdate && (
              <div
                className={`rounded-xl border p-3.5 text-xs space-y-3 ${
                  effectiveUpdate.hasUpdate
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-zinc-950/70 border-zinc-800 text-zinc-300'
                }`}
              >
                <p className="font-medium">
                  {effectiveUpdate.hasUpdate
                    ? `发现新版：${effectiveUpdate.latestTitle}`
                    : `已是最新版本（${effectiveUpdate.latestTitle}）`}
                </p>
                {effectiveUpdate.releaseNotes && (
                  <p className="text-[11px] text-zinc-400 whitespace-pre-line leading-relaxed">
                    {effectiveUpdate.releaseNotes}
                  </p>
                )}

                {nativeUpdaterSupported ? (
                  <div className="space-y-2.5 pt-0.5">
                    {downloadingApk ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300">
                          <span>
                            {downloadProgress?.status === 'connecting'
                              ? '正在连接服务器...'
                              : downloadProgress && downloadProgress.percent >= 0
                                ? `后台下载中 ${downloadProgress.percent}%`
                                : '后台下载中...'}
                          </span>
                          <span>
                            {downloadProgress && downloadProgress.downloadedBytes > 0
                              ? downloadProgress.totalBytes > 0
                                ? `${formatBytes(downloadProgress.downloadedBytes)} / ${formatBytes(downloadProgress.totalBytes)}`
                                : formatBytes(downloadProgress.downloadedBytes)
                              : ''}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-150"
                            style={{
                              width: `${
                                downloadProgress && downloadProgress.percent >= 0
                                  ? Math.max(4, downloadProgress.percent)
                                  : 25
                              }%`,
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCancelInAppUpdate()}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs cursor-pointer"
                        >
                          取消下载
                        </button>
                      </div>
                    ) : installState === 'permission_required' ? (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 space-y-2.5 text-amber-200">
                        <p className="text-[11px] leading-relaxed">
                          安装包已下载完成！首次在 App 内更新需打开一次系统「允许安装未知应用」开关。
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void openInstallPermissionSettings()}
                            className="px-3 py-1.5 rounded-lg bg-amber-400 text-zinc-950 font-semibold text-xs cursor-pointer"
                          >
                            前往开启权限
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTriggerCachedInstall()}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 text-zinc-950 font-semibold text-xs cursor-pointer"
                          >
                            已开启，立即安装
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleStartInAppUpdate(effectiveUpdate)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {effectiveUpdate.hasUpdate ? '应用内下载并安装' : '重新下载并安装'}
                        </button>

                        {installState === 'installing' && downloadedFileName && (
                          <button
                            type="button"
                            onClick={() => void handleTriggerCachedInstall()}
                            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs cursor-pointer"
                          >
                            重新调起安装
                          </button>
                        )}
                      </div>
                    )}

                    {installError && (
                      <p className="text-[11px] text-rose-400 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{installError}</span>
                      </p>
                    )}

                    <a
                      href={effectiveUpdate.apkDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-300"
                    >
                      备用：使用浏览器手动下载
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <a
                    href={effectiveUpdate.apkDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-zinc-950 font-semibold text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {effectiveUpdate.hasUpdate ? '下载新版覆盖安装' : '下载安装包'}
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* 子页 7：退出云账号与危险清空 */}
        {section === 'danger' && (
          <div className="space-y-3.5">
            {cloudUserEmail && (
              <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-100">退出当前云账号</p>
                  <p className="text-xs font-mono text-zinc-500 truncate mt-0.5">
                    {cloudUserEmail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onCloudSignOut()}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  退出登录
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-rose-950/20 border border-rose-500/30 p-4 space-y-3">
              <div className="flex items-center gap-2 text-rose-400">
                <ShieldAlert className="w-4 h-4" />
                <h3 className="text-sm font-semibold">永久清空保险箱</h3>
              </div>
              <p className="text-xs text-rose-200/80 leading-relaxed">
                将不可逆删除{cloudUserEmail ? '云端与本机' : '本机'}全部密文记录。输入{' '}
                <code className="font-mono text-rose-300">DELETE</code> 确认：
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="输入 DELETE"
                  className="flex-1 rounded-xl bg-zinc-950 border border-rose-500/30 px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                />
                <button
                  type="button"
                  disabled={deleteConfirmText !== 'DELETE' || resetBusy}
                  onClick={() => void handleReset()}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {resetBusy ? '清空中' : '确认清空'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    )
  }

  // 主菜单视图（一屏看完的原生 App 分组菜单）
  return (
    <section className="space-y-4">
      {/* 顶部紧凑账户与云同步卡 */}
      <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              cloudUserEmail
                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400'
            }`}
          >
            {cloudUserEmail ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-100 truncate">
              {cloudUserEmail ?? '本地零知识保险箱'}
            </p>
            <p className="text-xs font-mono text-zinc-500 truncate mt-0.5">
              {cloudUserEmail
                ? `Supabase 云同步 · v${cloudRevision ?? 1}`
                : 'AES-256-GCM 本地加密'}
            </p>
          </div>
        </div>

        {cloudUserEmail ? (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handlePull()}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${syncing ? 'animate-spin' : ''}`} />
            同步
          </button>
        ) : isCloudConfigured ? (
          <button
            type="button"
            onClick={onOpenCloudAuth}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-medium text-emerald-300 cursor-pointer"
          >
            连接云端
          </button>
        ) : null}
      </div>

      {/* 分组 1：安全与解锁 */}
      <div className="space-y-1.5">
        <p className="px-1 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">安全</p>
        <div className="rounded-2xl bg-zinc-900/75 border border-zinc-800/90 divide-y divide-zinc-800/70 overflow-hidden">
          <MenuRow
            icon={<ScanFace className="w-4 h-4 text-emerald-400" />}
            label="解锁方式"
            summary={unlockSummary}
            onClick={() => setSection('unlock')}
          />
          <MenuRow
            icon={<Timer className="w-4 h-4 text-sky-400" />}
            label="自动锁屏与通知"
            summary={autoLockLabel}
            onClick={() => setSection('autolock')}
          />
          <MenuRow
            icon={<KeyRound className="w-4 h-4 text-amber-400" />}
            label="修改主密码"
            summary="PBKDF2"
            onClick={() => setSection('password')}
          />
        </div>
      </div>

      {/* 分组 2：数据 */}
      <div className="space-y-1.5">
        <p className="px-1 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">数据</p>
        <div className="rounded-2xl bg-zinc-900/75 border border-zinc-800/90 divide-y divide-zinc-800/70 overflow-hidden">
          <MenuRow
            icon={<Download className="w-4 h-4 text-emerald-400" />}
            label="导入与离线备份"
            summary={backupSummary}
            onClick={() => setSection('backup')}
          />
          <MenuRow
            icon={<Trash2 className="w-4 h-4 text-amber-400" />}
            label="回收站"
            summary={trashEntries.length > 0 ? `${trashEntries.length} 条` : '空'}
            summaryHighlight={trashEntries.length > 0}
            onClick={() => setSection('trash')}
          />
        </div>
      </div>

      {/* 分组 3：应用 */}
      <div className="space-y-1.5">
        <p className="px-1 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">应用</p>
        <div className="rounded-2xl bg-zinc-900/75 border border-zinc-800/90 divide-y divide-zinc-800/70 overflow-hidden">
          <MenuRow
            icon={<Smartphone className="w-4 h-4 text-zinc-300" />}
            label="关于与检查更新"
            summary={
              effectiveUpdate?.hasUpdate
                ? `发现 v${effectiveUpdate.latestVersion ?? '新版'}`
                : `v${APP_VERSION}`
            }
            summaryHighlight={Boolean(effectiveUpdate?.hasUpdate)}
            onClick={() => setSection('about')}
          />
          <MenuRow
            icon={<ShieldAlert className="w-4 h-4 text-rose-400" />}
            label="账号与清空数据"
            summary={cloudUserEmail ? '退出 / 重置' : '重置'}
            danger
            onClick={() => setSection('danger')}
          />
        </div>
      </div>
    </section>
  )
}

interface MenuRowProps {
  icon: React.ReactNode
  label: string
  summary: string
  summaryHighlight?: boolean
  danger?: boolean
  onClick: () => void
}

function MenuRow({ icon, label, summary, summaryHighlight, danger, onClick }: MenuRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-800/40 active:bg-zinc-800/60 transition cursor-pointer text-left"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800/90 flex items-center justify-center shrink-0">
          {icon}
        </span>
        <span className={`text-sm font-medium truncate ${danger ? 'text-rose-300' : 'text-zinc-100'}`}>
          {label}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className={`text-xs font-mono ${
            summaryHighlight ? 'text-amber-300 font-semibold' : 'text-zinc-500'
          }`}
        >
          {summary}
        </span>
        <ChevronRight className="w-4 h-4 text-zinc-600" />
      </div>
    </button>
  )
}
