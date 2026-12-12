import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  FileUp,
  Fingerprint,
  Grid3x3,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Terminal,
  UploadCloud,
} from 'lucide-react'
import type { EncryptedVaultEnvelope } from '../types/vault'
import { isWebCryptoSupported } from '../lib/crypto'
import { evaluatePasswordStrength } from '../lib/passwordGenerator'
import { parseVaultBackupText } from '../lib/storage'
import { PinPad } from './PinPad'

interface LockScreenProps {
  isCloudConfigured: boolean
  cloudUserEmail: string | null
  cloudRevision: number | null
  cloudLoading: boolean
  cloudLoadError: string | null
  hasExistingVault: boolean
  hasLocalMigrationCandidate: boolean
  biometricAvailable: boolean
  biometricEnabled: boolean
  pinEnabled: boolean
  pinRemainingAttempts: number
  fingerprint: string | null
  lastUpdatedAt: string | null
  onOpenCloudAuth: () => void
  onCloudSignOut: () => Promise<void>
  onRetryCloudFetch: () => Promise<void>
  onCreateVault: (masterPassword: string) => Promise<void>
  onUnlockVault: (masterPassword: string) => Promise<void>
  onUnlockWithBiometric: () => Promise<void>
  onUnlockWithPin: (pin: string) => Promise<void>
  onImportVault: (envelope: EncryptedVaultEnvelope, masterPassword: string) => Promise<void>
  onMigrateLocalToCloud: (masterPassword: string) => Promise<void>
}

type Mode = 'unlock' | 'create' | 'import' | 'migrate'

export function LockScreen({
  isCloudConfigured,
  cloudUserEmail,
  cloudRevision,
  cloudLoading,
  cloudLoadError,
  hasExistingVault,
  hasLocalMigrationCandidate,
  biometricAvailable,
  biometricEnabled,
  pinEnabled,
  pinRemainingAttempts,
  fingerprint,
  lastUpdatedAt,
  onOpenCloudAuth,
  onCloudSignOut,
  onRetryCloudFetch,
  onCreateVault,
  onUnlockVault,
  onUnlockWithBiometric,
  onUnlockWithPin,
  onImportVault,
  onMigrateLocalToCloud,
}: LockScreenProps) {
  const [mode, setMode] = useState<Mode>(hasExistingVault ? 'unlock' : 'create')
  const [unlockView, setUnlockView] = useState<'pin' | 'password'>(pinEnabled ? 'pin' : 'password')
  const [pinInput, setPinInput] = useState('')
  const [pinBusy, setPinBusy] = useState(false)
  const [preferOfflineView, setPreferOfflineView] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [importedEnvelope, setImportedEnvelope] = useState<EncryptedVaultEnvelope | null>(null)
  const [importedFileName, setImportedFileName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [biometricBusy, setBiometricBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const cryptoSupported = isWebCryptoSupported()
  const strength = evaluatePasswordStrength(password)
  const isCloudMode = Boolean(cloudUserEmail)

  // 当已配置 Supabase 且未登录且用户未主动切回本地离线视图时，优先展示清晰的云端账号登录入口
  const showCloudFirstGate = isCloudConfigured && !isCloudMode && !preferOfflineView

  useEffect(() => {
    if (isCloudMode) {
      setPreferOfflineView(false)
    }
    setMode((prev) => {
      if (prev === 'import') return prev
      if (hasExistingVault) return 'unlock'
      if (prev === 'migrate' && hasLocalMigrationCandidate) return 'migrate'
      return 'create'
    })
    setError(null)
  }, [hasExistingVault, cloudUserEmail, isCloudMode, hasLocalMigrationCandidate])

  // 当 PIN 状态变化时自动对齐默认解锁方式（开启 PIN 默认优先显示 PIN 键盘，熔断后自动回退主密码）
  useEffect(() => {
    setUnlockView(pinEnabled ? 'pin' : 'password')
    setPinInput('')
  }, [pinEnabled, cloudUserEmail])

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode)
    setPassword('')
    setConfirmPassword('')
    setPinInput('')
    setError(null)
  }

  const handlePinComplete = async (pin: string) => {
    if (!cryptoSupported || busy || biometricBusy || pinBusy || cloudLoading) return
    setError(null)
    setPinBusy(true)
    try {
      await onUnlockWithPin(pin)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN 解锁失败')
      setPinInput('')
    } finally {
      setPinBusy(false)
    }
  }

  const handleBiometricUnlock = async () => {
    if (!cryptoSupported || busy || biometricBusy || cloudLoading) return
    setError(null)
    setBiometricBusy(true)
    try {
      await onUnlockWithBiometric()
    } catch (err) {
      setError(err instanceof Error ? err.message : '指纹 / 面容解锁失败，请改用主密码')
    } finally {
      setBiometricBusy(false)
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null)
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const envelope = parseVaultBackupText(text)
      setImportedEnvelope(envelope)
      setImportedFileName(file.name)
    } catch (err) {
      setImportedEnvelope(null)
      setImportedFileName('')
      setError(err instanceof Error ? err.message : '无法解析备份文件')
    } finally {
      e.target.value = ''
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cryptoSupported || busy || biometricBusy || cloudLoading) return
    setError(null)

    if (mode === 'create') {
      if (password.length < 8) {
        setError('为保障零知识加密强度，主密码至少需要 8 位字符')
        return
      }
      if (password !== confirmPassword) {
        setError('两次输入的主密码不一致')
        return
      }
      setBusy(true)
      try {
        await onCreateVault(password)
      } catch (err) {
        setError(err instanceof Error ? err.message : '初始化保险箱失败')
      } finally {
        setBusy(false)
      }
      return
    }

    if (mode === 'unlock') {
      if (!password) {
        setError('请输入主密码')
        return
      }
      setBusy(true)
      try {
        await onUnlockVault(password)
      } catch (err) {
        setError(err instanceof Error ? err.message : '解锁失败')
      } finally {
        setBusy(false)
      }
      return
    }

    if (mode === 'migrate') {
      if (!password) {
        setError('请输入本机旧保险箱的主密码以校验后上传')
        return
      }
      setBusy(true)
      try {
        await onMigrateLocalToCloud(password)
      } catch (err) {
        setError(err instanceof Error ? err.message : '迁移上传失败')
      } finally {
        setBusy(false)
      }
      return
    }

    if (mode === 'import') {
      if (!importedEnvelope) {
        setError('请先选择一个 .vault.json 加密备份文件')
        return
      }
      if (!password) {
        setError('请输入该备份文件对应的主密码以校验解密')
        return
      }
      setBusy(true)
      try {
        await onImportVault(importedEnvelope, password)
      } catch (err) {
        setError(err instanceof Error ? err.message : '导入验证失败')
      } finally {
        setBusy(false)
      }
    }
  }

  return (
    <div className="min-h-screen bg-[#09090B] bg-geek-grid flex flex-col items-center justify-center px-4 py-10 safe-pt safe-pb">
      <div className="w-full max-w-md">
        {/* 顶部极客品牌标识 */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shadow-[0_0_30px_rgba(16,185,129,0.18)] mb-4">
            <ShieldCheck className="w-7 h-7 text-emerald-400" />
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-[11px] font-mono text-emerald-400 tracking-wider uppercase mb-3">
            <Terminal className="w-3.5 h-3.5" />
            PBKDF2-600K · AES-256-GCM · ZERO-KNOWLEDGE
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">CipherVault</h1>
          <p className="text-sm text-zinc-400 mt-1.5">
            本地零知识加密密码保险箱 · 支持多端云同步与生物识别解锁
          </p>
        </div>

        {/* 安全上下文检测告警 */}
        {!cryptoSupported && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-rose-300">浏览器禁用了 Web Crypto API</p>
              <p className="mt-1 text-rose-200/80">
                请通过 <code className="font-mono">https://</code>（如 GitHub Pages）或{' '}
                <code className="font-mono">http://localhost</code> 访问本应用以启用硬件级安全加密。
              </p>
            </div>
          </div>
        )}

        {/* 首屏云端登录优先入口（新手机/未登录用户一眼看见账号登录） */}
        {showCloudFirstGate ? (
          <div className="rounded-2xl bg-zinc-900/85 backdrop-blur-xl border border-zinc-800 shadow-2xl p-6 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-zinc-100">登录云账号同步你的密码</h2>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  登录一次邮箱即可自动同步电脑与手机上的加密保险箱，并可在进入后开启指纹 / 面容一键解锁。
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenCloudAuth}
              className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition shadow-[0_0_24px_rgba(16,185,129,0.25)] cursor-pointer flex items-center justify-center gap-2"
            >
              <Cloud className="w-4 h-4" />
              邮箱登录 / 注册云端同步账号
            </button>

            <div className="pt-3 border-t border-zinc-800/90 flex items-center justify-between text-xs">
              <span className="text-zinc-500">
                {hasExistingVault ? '检测到本机已有离线保险箱' : '不想联网？也可纯本地离线使用'}
              </span>
              <button
                type="button"
                onClick={() => setPreferOfflineView(true)}
                className="text-zinc-300 hover:text-emerald-300 font-medium transition cursor-pointer"
              >
                {hasExistingVault ? '解锁本地保险箱 →' : '仅用本地模式 →'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 云端同步状态栏 */}
            <div className="mb-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 px-4 py-3">
              {cloudUserEmail ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center shrink-0">
                      <Cloud className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
                        <span>Supabase 云同步已连接</span>
                        {cloudRevision !== null && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30">
                            v{cloudRevision}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] font-mono text-zinc-400 truncate">
                        {cloudUserEmail}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onRetryCloudFetch()}
                      disabled={cloudLoading}
                      title="重新拉取云端密文"
                      className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-100 transition cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${cloudLoading ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onCloudSignOut()}
                      title="退出云账号"
                      className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : isCloudConfigured ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                      <Cloud className="w-4 h-4 text-zinc-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-200">当前为本地离线模式</p>
                      <p className="text-[11px] text-zinc-500">登录后可在电脑与手机自动同步</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCloudAuth}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-medium text-emerald-300 transition cursor-pointer"
                  >
                    登录 / 注册
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 text-xs text-zinc-400">
                  <CloudOff className="w-4 h-4 text-zinc-500 shrink-0" />
                  <p className="leading-relaxed">
                    当前运行于<strong className="text-zinc-200"> 本地离线模式</strong>。配置{' '}
                    <code className="font-mono text-zinc-300">.env.local</code> 即可启用多端云同步。
                  </p>
                </div>
              )}
            </div>

            {/* 云端拉取报错提醒 */}
            {cloudLoadError && (
              <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{cloudLoadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void onRetryCloudFetch()}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-medium cursor-pointer"
                >
                  重试
                </button>
              </div>
            )}

            {/* 主解锁 / 初始化卡片 */}
            <div className="rounded-2xl bg-zinc-900/85 backdrop-blur-xl border border-zinc-800 shadow-2xl overflow-hidden">
              {/* 模式切换标签 */}
              <div className="grid grid-cols-2 border-b border-zinc-800 bg-zinc-950/60 p-1.5 gap-1.5">
                <button
                  type="button"
                  onClick={() => switchMode(hasExistingVault ? 'unlock' : 'create')}
                  className={`flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-xl transition cursor-pointer ${
                    mode === 'unlock' || mode === 'create'
                      ? 'bg-zinc-800 text-zinc-100 shadow-sm border border-zinc-700/80'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  {hasExistingVault
                    ? isCloudMode
                      ? '解锁云端保险箱'
                      : '解锁本地保险箱'
                    : isCloudMode
                      ? '创建云端保险箱'
                      : '创建本地保险箱'}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('import')}
                  className={`flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-xl transition cursor-pointer ${
                    mode === 'import'
                      ? 'bg-zinc-800 text-zinc-100 shadow-sm border border-zinc-700/80'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <FileUp className="w-3.5 h-3.5" />
                  {isCloudMode ? '导入备份并上云' : '从密文备份恢复'}
                </button>
              </div>

              {/* 检测到 V1 本地数据时的迁移快捷引导 */}
              {isCloudMode && !hasExistingVault && hasLocalMigrationCandidate && !cloudLoading && (
                <div className="mx-6 mt-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-center justify-between gap-3">
                  <div className="text-xs text-emerald-200/90 leading-relaxed">
                    <p className="font-medium text-emerald-300">检测到本机已有旧版保险箱</p>
                    <p className="text-[11px] text-emerald-200/75 mt-0.5">
                      可直接将本机已有数据校验后一键同步到你的云端账号。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchMode(mode === 'migrate' ? 'create' : 'migrate')}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    {mode === 'migrate' ? '改为新建' : '一键上云'}
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="p-6 space-y-5">
                {cloudLoading && (
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 px-4 py-3 text-xs text-zinc-400 flex items-center gap-2.5">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
                    正在从 Supabase 拉取你的加密保险箱...
                  </div>
                )}

                {mode === 'unlock' && fingerprint && !cloudLoading && (
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/90 px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-zinc-400">
                      <Fingerprint className="w-4 h-4 text-emerald-400" />
                      <span>{isCloudMode ? '云端密文指纹' : '本地密文指纹'}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-emerald-300 tracking-wider">
                        {fingerprint}
                      </span>
                      {lastUpdatedAt && (
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          更新于 {new Date(lastUpdatedAt).toLocaleString('zh-CN')}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* 模式一：6 位数字 PIN 极速解锁（0 延迟瞬开，支持与指纹/主密码自由切换） */}
                {mode === 'unlock' && pinEnabled && unlockView === 'pin' && !cloudLoading ? (
                  <div className="space-y-4">
                    <PinPad
                      value={pinInput}
                      onChange={(next) => {
                        setPinInput(next)
                        if (error) setError(null)
                      }}
                      onComplete={(pin) => void handlePinComplete(pin)}
                      disabled={!cryptoSupported || pinBusy || biometricBusy}
                      hasError={Boolean(error)}
                      caption={
                        pinBusy
                          ? '正在极速验证 PIN 并本地解密...'
                          : pinRemainingAttempts < 5
                            ? `输入 6 位快捷 PIN 码（剩余 ${pinRemainingAttempts} 次机会）`
                            : '输入本机 6 位快捷 PIN 码（输满自动进入）'
                      }
                    />

                    {error && (
                      <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                        <span>{error}</span>
                      </div>
                    )}

                    <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-center gap-4 text-xs">
                      {biometricEnabled && (
                        <button
                          type="button"
                          disabled={biometricBusy || pinBusy}
                          onClick={() => void handleBiometricUnlock()}
                          className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 transition cursor-pointer disabled:opacity-50"
                        >
                          <ScanFace className="w-3.5 h-3.5" />
                          {biometricBusy ? '指纹验证中...' : '改用指纹 / 面容'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={pinBusy}
                        onClick={() => {
                          setUnlockView('password')
                          setError(null)
                        }}
                        className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        改用长主密码解锁
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* 已开启 PIN 但临时切到长主密码时，提供一键返回 PIN 键盘入口 */}
                    {mode === 'unlock' && pinEnabled && unlockView === 'password' && !cloudLoading && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setUnlockView('pin')
                            setError(null)
                          }}
                          className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 transition cursor-pointer"
                        >
                          <Grid3x3 className="w-3.5 h-3.5" />
                          切回 6 位 PIN 快捷解锁
                        </button>
                      </div>
                    )}

                    {/* 已开启指纹 / 面容一键解锁时，首推硬件生物识别大按钮 */}
                    {mode === 'unlock' && biometricEnabled && !cloudLoading && (
                      <div className="space-y-3">
                        <button
                          type="button"
                          disabled={!cryptoSupported || busy || biometricBusy}
                          onClick={() => void handleBiometricUnlock()}
                          className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-semibold text-sm transition shadow-[0_0_28px_rgba(16,185,129,0.28)] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2.5"
                        >
                          {biometricBusy ? (
                            <>
                              <span className="w-4 h-4 rounded-full border-2 border-zinc-950/30 border-t-zinc-950 animate-spin" />
                              正在验证指纹 / 面容并硬件解封...
                            </>
                          ) : (
                            <>
                              <ScanFace className="w-5 h-5" />
                              使用指纹 / 面容一键解锁
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-3 text-[11px] text-zinc-600">
                          <div className="h-px flex-1 bg-zinc-800" />
                          <span>或手动输入主密码</span>
                          <div className="h-px flex-1 bg-zinc-800" />
                        </div>
                      </div>
                    )}

                    {mode === 'migrate' && (
                      <div className="rounded-xl bg-zinc-950/80 border border-emerald-500/30 px-3.5 py-3 text-xs text-zinc-300 leading-relaxed">
                        请输入你原来本机保险箱的<strong className="text-emerald-300">主密码</strong>
                        ：验证解密无误后，将原封不动地以加密密文上传至你的 Supabase 云账号。
                      </div>
                    )}

                    {mode === 'import' && (
                      <div className="space-y-2">
                        <label className="block text-xs font-medium text-zinc-300">
                          选择加密备份文件（.vault.json）
                        </label>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".json,.vault"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full rounded-xl border border-dashed border-zinc-700 hover:border-emerald-500/60 bg-zinc-950/60 px-4 py-5 text-center transition cursor-pointer group"
                        >
                          <FileUp className="w-6 h-6 text-zinc-500 group-hover:text-emerald-400 mx-auto mb-2 transition" />
                          {importedFileName ? (
                            <div>
                              <p className="text-xs font-mono text-emerald-300 break-all">
                                {importedFileName}
                              </p>
                              <p className="text-[11px] text-zinc-500 mt-1">
                                密文格式校验通过，点击可重新选择
                              </p>
                            </div>
                          ) : (
                            <div>
                              <p className="text-xs text-zinc-300">点击选择本地 .vault.json 加密备份</p>
                              <p className="text-[11px] text-zinc-500 mt-1">
                                导入前会验证主密码解密成功，确保文件未损坏
                              </p>
                            </div>
                          )}
                        </button>
                        {hasExistingVault && (
                          <p className="text-[11px] text-amber-400/90 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            验证解密成功后，将覆盖当前{isCloudMode ? '云端' : '本机'}保险箱数据
                          </p>
                        )}
                      </div>
                    )}

                    {/* 保险箱主密码输入框 */}
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-zinc-300">
                        {mode === 'create'
                          ? '设置保险箱主密码（仅本地加解密，永不上传）'
                          : mode === 'import'
                            ? '输入该备份文件对应的主密码'
                            : mode === 'migrate'
                              ? '输入原本地保险箱主密码'
                              : '输入保险箱主密码'}
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            mode === 'create'
                              ? '至少 8 位，建议字母 + 数字 + 符号'
                              : '输入主密码解锁'
                          }
                          autoFocus={!biometricEnabled && !pinEnabled}
                          autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                          className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/20 pl-10 pr-10 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? '隐藏主密码' : '显示主密码'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {mode === 'create' && password.length > 0 && (
                        <div className="pt-1 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-zinc-500">
                              主密码强度（熵值 {strength.entropyBits} bits）
                            </span>
                            <span className={`font-medium ${strength.textClass}`}>
                              {strength.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {[1, 2, 3, 4].map((level) => (
                              <div
                                key={level}
                                className={`h-1 rounded-full transition-colors ${
                                  strength.score >= level ? strength.barClass : 'bg-zinc-800'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {mode === 'create' && (
                      <div className="space-y-2">
                        <label className="block text-xs font-medium text-zinc-300">
                          确认保险箱主密码
                        </label>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="再次输入主密码确认"
                          autoComplete="new-password"
                          className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/20 px-3.5 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none transition"
                        />
                      </div>
                    )}

                    {error && (
                      <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                        <span>{error}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={!cryptoSupported || busy || biometricBusy || cloudLoading}
                      className={`w-full py-2.5 px-4 rounded-xl font-semibold text-sm transition cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 ${
                        mode === 'unlock' && biometricEnabled
                          ? 'bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 disabled:opacity-50'
                          : 'bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 shadow-[0_0_24px_rgba(16,185,129,0.22)]'
                      }`}
                    >
                      {busy ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                          正在执行 PBKDF2 密钥派生...
                        </>
                      ) : mode === 'create' ? (
                        isCloudMode ? '加密初始化并同步到云端' : '加密初始化本地保险箱'
                      ) : mode === 'migrate' ? (
                        '验证主密码并一键迁移上云'
                      ) : mode === 'import' ? (
                        isCloudMode ? '验证解密并覆盖上传云端' : '验证主密码并导入恢复'
                      ) : (
                        '解密并进入保险箱'
                      )}
                    </button>

                    {mode === 'unlock' && !pinEnabled && !cloudLoading && (
                      <p className="text-center text-[11px] text-zinc-500">
                        提示：解锁进入后可在设置中开启「6 位数字 PIN」
                        {biometricAvailable ? '或「指纹 / 面容」' : ''}快捷解锁
                      </p>
                    )}

                    {mode === 'create' && (
                      <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-3 text-[11px] leading-relaxed text-amber-200/80">
                        <p className="font-medium text-amber-300 mb-1">零知识安全须知</p>
                        <p>
                          {isCloudMode
                            ? 'Supabase 只会收到浏览器本地加密后的密文，无法帮你找回「保险箱主密码」。请牢记主密码并偶尔导出 .vault.json 离线兜底。'
                            : '纯本地模式无任何后台找回通道。请务必牢记主密码，并在录入重要账号后定期导出 .vault.json 密文备份。'}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </form>
            </div>
          </>
        )}

        <p className="text-center text-[11px] text-zinc-600 mt-6 font-mono">
          END-TO-END ENCRYPTED · WEBAUTHN PRF · RLS PROTECTED
        </p>
      </div>
    </div>
  )
}
