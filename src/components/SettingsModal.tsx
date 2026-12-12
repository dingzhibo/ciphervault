import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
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
  X,
} from 'lucide-react'
import {
  AUTO_LOCK_OPTIONS,
  type EncryptedVaultEnvelope,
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
  checkForAppUpdate,
  RELEASE_PAGE_URL,
  type AppUpdateCheckResult,
} from '../lib/appUpdate'
import { isNativeReminderSupported } from '../lib/localNotify'
import { parseVaultBackupText } from '../lib/storage'
import { PinPad } from './PinPad'

interface SettingsModalProps {
  settings: VaultSettings
  fingerprint: string | null
  isCloudConfigured: boolean
  cloudUserEmail: string | null
  cloudRevision: number | null
  biometricAvailable: boolean
  biometricBinding: BiometricStatusInfo | null
  pinBinding: PinBindingRecord | null
  onClose: () => void
  onOpenCloudAuth: () => void
  onCloudSignOut: () => Promise<void>
  onPullCloudLatest: () => Promise<void>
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

export function SettingsModal({
  settings,
  fingerprint,
  isCloudConfigured,
  cloudUserEmail,
  cloudRevision,
  biometricAvailable,
  biometricBinding,
  pinBinding,
  onClose,
  onOpenCloudAuth,
  onCloudSignOut,
  onPullCloudLatest,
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
}: SettingsModalProps) {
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
  const [updateResult, setUpdateResult] = useState<AppUpdateCheckResult | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [notifyBusy, setNotifyBusy] = useState(false)

  const nativeNotifySupported = isNativeReminderSupported()
  const nativeNotifyEnabled = settings.enableNativeReminders !== false

  const handleCheckUpdate = async () => {
    if (updateChecking) return
    setUpdateChecking(true)
    setUpdateError(null)
    try {
      const res = await checkForAppUpdate()
      setUpdateResult(res)
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : '检查更新失败')
    } finally {
      setUpdateChecking(false)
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

  const handleEnableOrUpgradeBiometric = async () => {
    setBiometricError(null)
    setBiometricSuccess(null)
    setBiometricBusy(true)
    setBiometricStage('正在唤醒系统指纹 / 面容...')
    try {
      await onEnableBiometric((stage) => setBiometricStage(stage))
      setBiometricSuccess('已开启极速指纹 / 面容一键解锁！下次按完指纹几毫秒即可进入。')
    } catch (err) {
      setBiometricError(err instanceof Error ? err.message : '开启指纹 / 面容解锁失败')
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
      setBiometricSuccess('已关闭并清除本设备的指纹 / 面容绑定凭据')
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
        setPinError('两次输入的 6 位 PIN 不一致，请重新输入')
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
        setPinSuccess('已开启本机 6 位数字 PIN 快捷解锁！下次锁屏直接点 6 个数字即可秒进。')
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
      setImportError('请输入该备份文件的主密码以验证解密')
      return
    }
    setImportBusy(true)
    try {
      await onImportBackup(importEnvelope, importPassword)
      onClose()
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

    if (!currentPwd) {
      setPwdError('请输入当前主密码')
      return
    }
    if (newPwd.length < 8) {
      setPwdError('新主密码长度至少 8 位')
      return
    }
    if (newPwd !== confirmNewPwd) {
      setPwdError('两次输入的新主密码不一致')
      return
    }

    setPwdBusy(true)
    try {
      await onChangeMasterPassword(currentPwd, newPwd)
      setCurrentPwd('')
      setNewPwd('')
      setConfirmNewPwd('')
      setPwdSuccess(
        cloudUserEmail
          ? '主密码已更换并同步至云端（若已开启指纹解锁，请在上方重新绑定新主密码）'
          : '主密码已更换并重新加密（若已开启指纹解锁，请在上方重新绑定新主密码）',
      )
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : '修改主密码失败')
    } finally {
      setPwdBusy(false)
    }
  }

  const handleReset = async () => {
    if (deleteConfirmText !== 'DELETE' || resetBusy) return
    setResetBusy(true)
    try {
      await onResetVault()
      onClose()
    } finally {
      setResetBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center modal-safe-overlay overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/70">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">保险箱安全、生物识别与云同步设置</h2>
            <p className="text-xs text-zinc-500 mt-0.5 font-mono">
              密文指纹: {fingerprint ?? 'N/A'} · PBKDF2-600K + AES-256-GCM
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6 max-h-[82vh] overflow-y-auto">
          {/* 0. 6 位数字 PIN 快捷解锁（手机端 0 延迟推荐） */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <Grid3x3 className="w-4 h-4 text-emerald-400" />
              6 位数字 PIN 快捷解锁（手机 0 延迟推荐）
            </h3>
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-zinc-200">
                    {pinBinding
                      ? '本设备已开启 6 位数字 PIN 快捷解锁'
                      : '推荐手机端开启：0 毫秒瞬弹数字键盘，不卡 Google 服务'}
                  </p>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    {pinBinding
                      ? `设置于 ${new Date(pinBinding.createdAt).toLocaleString('zh-CN')} · 仅存本机且不上传云端，连续输错 ${pinBinding.maxAttempts} 次自动销毁回退长主密码。`
                      : '可与指纹解锁自由共存或按设备单独选用；本机加密封装，连续输错 5 次自动销毁熔断。'}
                  </p>
                </div>

                {pinWizardStep === 'idle' && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={startPinWizard}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Grid3x3 className="w-3.5 h-3.5" />
                      {pinBinding ? '修改 PIN' : '设置 6 位 PIN'}
                    </button>
                    {pinBinding && (
                      <button
                        type="button"
                        onClick={() => {
                          onDisablePin()
                          setPinSuccess('已关闭并清除本设备的 6 位 PIN 绑定')
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-300 transition cursor-pointer"
                      >
                        关闭 PIN
                      </button>
                    )}
                  </div>
                )}
              </div>

              {pinWizardStep !== 'idle' && (
                <div className="pt-3 border-t border-zinc-800/80 space-y-3">
                  <PinPad
                    value={pinDraftInput}
                    onChange={(next) => {
                      setPinDraftInput(next)
                      if (pinError) setPinError(null)
                    }}
                    onComplete={(pin) => void handlePinWizardComplete(pin)}
                    disabled={pinBusy}
                    hasError={Boolean(pinError)}
                    caption={
                      pinBusy
                        ? '正在本地加密封装 PIN...'
                        : pinWizardStep === 'first'
                          ? '第 1/2 步：请点击输入 6 位数字 PIN 码'
                          : '第 2/2 步：请再次输入相同的 6 位 PIN 码确认'
                    }
                  />
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={cancelPinWizard}
                      className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      取消设置
                    </button>
                  </div>
                </div>
              )}

              {pinError && (
                <p className="text-xs text-rose-400 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{pinError}</span>
                </p>
              )}
              {pinSuccess && <p className="text-xs text-emerald-400">{pinSuccess}</p>}
            </div>
          </section>

          {/* 1. 指纹 / 面容生物识别一键解锁 */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <ScanFace className="w-4 h-4 text-emerald-400" />
              {isNativeAndroidBiometricRuntime()
                ? '指纹 / 面容一键解锁（安卓原生安全芯片 · 离线秒开）'
                : '指纹 / 面容一键解锁（WebAuthn PRF 硬件加密）'}
            </h3>
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-zinc-200">
                    {biometricBinding
                      ? biometricBinding.engine === 'android-keystore'
                        ? '已开启安卓原生安全芯片指纹解锁（0.1 秒离线秒弹）'
                        : biometricBinding.fastUnlockReady
                          ? '本设备已开启「极速」指纹 / 面容解锁'
                          : '本设备已开启指纹解锁（可升级为极速模式）'
                      : biometricAvailable
                        ? isNativeAndroidBiometricRuntime()
                          ? '本机已就绪安卓底层硬件指纹，不走 Google 服务秒开'
                          : '本设备支持指纹 / 面容 / Windows Hello 解锁'
                        : '当前设备未检测到可用的指纹 / 面容硬件认证器'}
                  </p>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    {biometricBinding
                      ? biometricBinding.engine === 'android-keystore'
                        ? `绑定于 ${new Date(biometricBinding.createdAt).toLocaleString('zh-CN')} · 由 AndroidKeyStore 芯片硬件密钥加密，纯离线秒弹且绝不上传云端。`
                        : biometricBinding.fastUnlockReady
                          ? `绑定于 ${new Date(biometricBinding.createdAt).toLocaleString('zh-CN')} · 已硬件缓存派生密钥，按完指纹跳过 60 万次哈希仅需几毫秒。`
                          : `绑定于 ${new Date(biometricBinding.createdAt).toLocaleString('zh-CN')} · 旧版绑定每次仍需重跑 60 万次哈希，点击「升级极速模式」即可秒开。`
                      : isNativeAndroidBiometricRuntime()
                        ? '使用安卓底层 BiometricPrompt + AndroidKeyStore 硬件加密，0 联网秒弹，和原生银行 App 一样快。'
                        : '仅用当前设备安全芯片通过 WebAuthn PRF 派生密钥加密封装，绝不明文落盘。'}
                  </p>
                </div>

                {biometricBinding ? (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!biometricBinding.fastUnlockReady && (
                      <button
                        type="button"
                        disabled={biometricBusy}
                        onClick={() => void handleEnableOrUpgradeBiometric()}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 text-zinc-950 text-xs font-semibold transition cursor-pointer"
                      >
                        {biometricBusy ? (biometricStage ?? '升级中...') : '升级极速模式'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={biometricBusy}
                      onClick={() => void handleToggleBiometric()}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-300 transition cursor-pointer"
                    >
                      关闭绑定
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!biometricAvailable || biometricBusy}
                    onClick={() => void handleToggleBiometric()}
                    className="shrink-0 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ScanFace className="w-3.5 h-3.5" />
                    {biometricBusy ? (biometricStage ?? '等待系统验证...') : '立即开启'}
                  </button>
                )}
              </div>

              {biometricError && (
                <p className="text-xs text-rose-400 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{biometricError}</span>
                </p>
              )}
              {biometricSuccess && (
                <p className="text-xs text-emerald-400">{biometricSuccess}</p>
              )}
            </div>
          </section>

          {/* 1. Supabase 云同步账户状态 */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              {cloudUserEmail ? (
                <Cloud className="w-4 h-4 text-emerald-400" />
              ) : (
                <CloudOff className="w-4 h-4 text-zinc-500" />
              )}
              Supabase 零知识云同步
            </h3>
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4">
              {cloudUserEmail ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-emerald-300 truncate">{cloudUserEmail}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      当前云端乐观锁版本：<span className="font-mono text-zinc-300">v{cloudRevision ?? 1}</span>
                      （仅同步 AES-256 密文）
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onPullCloudLatest()}
                      className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      立即拉取
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void onCloudSignOut()
                        onClose()
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs text-rose-300 inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      退出云账号
                    </button>
                  </div>
                </div>
              ) : isCloudConfigured ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-zinc-400">
                    当前处于本地模式。登录 Supabase 后可自动在电脑与手机间端到端同步密文。
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenCloudAuth()
                    }}
                    className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-medium text-emerald-300 transition cursor-pointer"
                  >
                    登录 / 注册云账号
                  </button>
                </div>
              ) : (
                <p className="text-xs text-zinc-400 leading-relaxed">
                  尚未检测到 Supabase 环境变量。复制 <code className="font-mono text-zinc-200">.env.example</code> 为{' '}
                  <code className="font-mono text-zinc-200">.env.local</code> 并填入你的免费 Supabase 项目 URL 与 Publishable Key 即可启用。
                </p>
              )}
            </div>
          </section>

          {/* 2. 加密备份与导入 */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                <Download className="w-4 h-4 text-emerald-400" />
                离线加密备份与迁移（.vault.json）
              </h3>
              {settings.lastExportedAt && (
                <span className="text-[11px] font-mono text-zinc-500">
                  上次导出: {settings.lastExportedAt.slice(0, 10)}
                </span>
              )}
            </div>
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  导出文件仅包含强加密密文，作为云同步之外的离线双保险，可安全存于 U 盘或网盘。
                </p>
                <button
                  type="button"
                  onClick={() => void onExportBackup()}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  导出加密备份
                </button>
              </div>

              <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.vault"
                  onChange={handleSelectBackupFile}
                  className="hidden"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-300">
                    从已有密文备份覆盖{cloudUserEmail ? '云端与本机' : '本机'}数据：
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    选择 .vault.json
                  </button>
                </div>

                {importEnvelope && (
                  <form onSubmit={handleConfirmImport} className="space-y-2.5 pt-1">
                    <p className="text-[11px] font-mono text-emerald-300">
                      已读取文件: {importFileName}
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={importPassword}
                        onChange={(e) => setImportPassword(e.target.value)}
                        placeholder="输入该备份文件的主密码以验证覆盖"
                        className="flex-1 rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                      />
                      <button
                        type="submit"
                        disabled={importBusy}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold transition cursor-pointer shrink-0"
                      >
                        {importBusy ? '校验中...' : '校验并覆盖'}
                      </button>
                    </div>
                  </form>
                )}

                {importError && (
                  <p className="text-xs text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {importError}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 3. 自动锁屏与离线通知设置 */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <Timer className="w-4 h-4 text-emerald-400" />
              自动锁屏与离线防回收通知
            </h3>
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-zinc-400">
                  超过设定时间无鼠标/键盘操作时，自动清空内存中的明文数据并回到锁屏页。
                </p>
                <select
                  value={settings.autoLockMinutes}
                  onChange={(e) => void onUpdateAutoLock(Number(e.target.value))}
                  className="sm:w-52 rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-xs text-zinc-100 outline-none shrink-0"
                >
                  {AUTO_LOCK_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-3 border-t border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-emerald-400" />
                    安卓原生离线防回收本地通知
                  </p>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    {nativeNotifySupported
                      ? '到期日上午 09:30 纯离线提醒登录打卡，通知栏仅显示数量绝不泄露具体平台名。'
                      : '当前为网页版；安装 Android APK 后可启用系统级离线防回收到期推送。'}
                  </p>
                </div>
                {nativeNotifySupported && (
                  <button
                    type="button"
                    disabled={notifyBusy}
                    onClick={() => void handleToggleNotify()}
                    className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer border ${
                      nativeNotifyEnabled
                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-300'
                        : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-400'
                    }`}
                  >
                    {notifyBusy ? '配置中...' : nativeNotifyEnabled ? '已开启提醒' : '点击开启提醒'}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 3.5 关于与版本检查更新 */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              关于 CipherVault 与版本检查更新
            </h3>
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-mono text-zinc-200">
                    当前版本：v{APP_VERSION} ({BUILD_COMMIT})
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    通过无限制静态清单检测最新 Android APK（固定签名版可直接原地覆盖升级）
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={updateChecking}
                    onClick={() => void handleCheckUpdate()}
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
                    {updateChecking ? '检查中...' : '检查新版 APK'}
                  </button>
                  <a
                    href={RELEASE_PAGE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1 transition"
                  >
                    Releases
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {updateError && (
                <p className="text-xs text-rose-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {updateError}
                </p>
              )}

              {updateResult && (
                <div
                  className={`rounded-xl border p-3 text-xs space-y-2 ${
                    updateResult.hasUpdate
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                      : 'bg-zinc-900/70 border-zinc-800 text-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-medium">
                      {updateResult.hasUpdate
                        ? `发现新版：${updateResult.latestTitle}`
                        : `当前已是最新版本（${updateResult.latestTitle}）`}
                    </span>
                    {updateResult.apkSizeMb && (
                      <span className="font-mono text-[11px] text-zinc-400">
                        {updateResult.apkSizeMb}
                      </span>
                    )}
                  </div>
                  {updateResult.releaseNotes && (
                    <p className="text-[11px] text-zinc-400 leading-relaxed whitespace-pre-line">
                      {updateResult.releaseNotes}
                    </p>
                  )}
                  <a
                    href={updateResult.apkDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {updateResult.hasUpdate ? '下载新版 APK 覆盖安装' : '前往下载 APK 安装包'}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          </section>

          {/* 4. 修改主密码 */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-400" />
              修改保险箱主密码（重新派生密钥加密）
            </h3>
            <form
              onSubmit={handlePasswordChange}
              className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 space-y-3"
            >
              <input
                type="password"
                value={currentPwd}
                onChange={(e) => setCurrentPwd(e.target.value)}
                placeholder="输入当前主密码"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="新主密码（至少 8 位）"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                />
                <input
                  type="password"
                  value={confirmNewPwd}
                  onChange={(e) => setConfirmNewPwd(e.target.value)}
                  placeholder="确认新主密码"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                />
              </div>

              {pwdError && <p className="text-xs text-rose-400">{pwdError}</p>}
              {pwdSuccess && <p className="text-xs text-emerald-400">{pwdSuccess}</p>}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-100 transition cursor-pointer"
                >
                  {pwdBusy ? '重新加密中...' : '更新主密码'}
                </button>
              </div>
            </form>
          </section>

          {/* 5. 危险区：清空数据 */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" />
              危险操作：清空{cloudUserEmail ? '云端与本机缓存' : '本机浏览器'}保险箱
            </h3>
            <div className="rounded-xl bg-rose-500/5 border border-rose-500/25 p-4 space-y-3">
              <p className="text-xs text-rose-200/80 leading-relaxed">
                {cloudUserEmail
                  ? '此操作会永久删除你当前 Supabase 账号下的云端密文行及本机缓存。若未提前导出 .vault.json 备份，数据将永久无法恢复。'
                  : '此操作会彻底删除当前浏览器中存储的加密保险箱。若未提前导出 .vault.json 备份，数据将永久无法恢复。'}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="输入 DELETE 以确认清空"
                  className="flex-1 rounded-xl bg-zinc-950 border border-rose-500/30 px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 outline-none"
                />
                <button
                  type="button"
                  disabled={deleteConfirmText !== 'DELETE' || resetBusy}
                  onClick={() => void handleReset()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {resetBusy ? '清空中...' : '永久清空数据'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
