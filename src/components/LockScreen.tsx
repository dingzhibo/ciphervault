import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  FileUp,
  Fingerprint,
  Grid3x3,
  KeyRound,
  LogOut,
  RefreshCw,
  ScanFace,
  ShieldCheck,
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
  biometricChecking: boolean
  autoPromptBiometric: boolean
  pinEnabled: boolean
  pinRemainingAttempts: number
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
type UnlockView = 'biometric' | 'pin' | 'password'

function getPreferredUnlockView(biometricEnabled: boolean, pinEnabled: boolean): UnlockView {
  if (biometricEnabled) return 'biometric'
  if (pinEnabled) return 'pin'
  return 'password'
}

function isBiometricCancelledError(message: string): boolean {
  return message.includes('已取消') || /cancel|abort|notallowederror/i.test(message)
}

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
  biometricChecking,
  autoPromptBiometric,
  pinEnabled,
  pinRemainingAttempts,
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
  const [unlockView, setUnlockView] = useState<UnlockView>(() =>
    getPreferredUnlockView(biometricEnabled, pinEnabled),
  )
  const [methodSheetOpen, setMethodSheetOpen] = useState(false)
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
  const userPickedViewRef = useRef(false)
  const autoPromptedKeyRef = useRef<string | null>(null)
  const biometricBusyRef = useRef(false)

  const cryptoSupported = isWebCryptoSupported()
  const strength = evaluatePasswordStrength(password)
  const isCloudMode = Boolean(cloudUserEmail)
  const showCloudFirstGate = isCloudConfigured && !isCloudMode && !preferOfflineView
  const scopeKey = cloudUserEmail ?? 'local'

  useEffect(() => {
    userPickedViewRef.current = false
    autoPromptedKeyRef.current = null
  }, [scopeKey])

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

  // 当指纹 / PIN 状态变化或加载完成时，自动对齐首选解锁方式（优先级：生物识别 > PIN > 主密码）
  useEffect(() => {
    if (!userPickedViewRef.current) {
      setUnlockView(getPreferredUnlockView(biometricEnabled, pinEnabled))
    } else if (unlockView === 'biometric' && !biometricEnabled) {
      setUnlockView(getPreferredUnlockView(false, pinEnabled))
    } else if (unlockView === 'pin' && !pinEnabled) {
      setUnlockView(getPreferredUnlockView(biometricEnabled, false))
    }
    setPinInput('')
  }, [biometricEnabled, pinEnabled, cloudUserEmail, unlockView])

  const triggerBiometricUnlock = useCallback(
    async (options?: { silentCancel?: boolean }) => {
      if (!cryptoSupported || busy || biometricBusyRef.current || cloudLoading) return
      setError(null)
      biometricBusyRef.current = true
      setBiometricBusy(true)
      try {
        await onUnlockWithBiometric()
      } catch (err) {
        const msg = err instanceof Error ? err.message : '指纹 / 面容解锁失败，可切换其他登录方式'
        if (options?.silentCancel && isBiometricCancelledError(msg)) {
          // 用户在系统弹窗点击「取消」或浏览器拦截无手势自动弹窗时，静默停留在当前页不报红错
          setError(null)
        } else if (!isBiometricCancelledError(msg)) {
          setError(msg)
        }
      } finally {
        biometricBusyRef.current = false
        setBiometricBusy(false)
      }
    },
    [busy, cloudLoading, cryptoSupported, onUnlockWithBiometric],
  )

  // 冷启动 / 自动超时锁屏后，若已开启生物识别，自动拉起一次系统指纹 / 面容验证框
  useEffect(() => {
    if (
      !autoPromptBiometric ||
      !cryptoSupported ||
      showCloudFirstGate ||
      cloudLoading ||
      biometricChecking ||
      mode !== 'unlock' ||
      !hasExistingVault ||
      unlockView !== 'biometric' ||
      !biometricEnabled
    ) {
      return
    }
    if (autoPromptedKeyRef.current === scopeKey) {
      return
    }

    const timer = window.setTimeout(() => {
      autoPromptedKeyRef.current = scopeKey
      void triggerBiometricUnlock({ silentCancel: true })
    }, 120)

    return () => {
      window.clearTimeout(timer)
    }
  }, [
    autoPromptBiometric,
    biometricChecking,
    biometricEnabled,
    cloudLoading,
    cryptoSupported,
    hasExistingVault,
    mode,
    scopeKey,
    showCloudFirstGate,
    triggerBiometricUnlock,
    unlockView,
  ])

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode)
    setPassword('')
    setConfirmPassword('')
    setPinInput('')
    setError(null)
  }

  const selectUnlockView = (nextView: UnlockView, autoTriggerBio = false) => {
    userPickedViewRef.current = true
    setMode('unlock')
    setUnlockView(nextView)
    setPassword('')
    setPinInput('')
    setError(null)
    setMethodSheetOpen(false)
    if (nextView === 'biometric' && autoTriggerBio) {
      window.setTimeout(() => {
        void triggerBiometricUnlock({ silentCancel: true })
      }, 60)
    }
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
        setError('主密码至少需要 8 位字符')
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
        setError('请输入原本地保险箱的主密码')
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
        setError('请先选择一个 .vault.json 备份文件')
        return
      }
      if (!password) {
        setError('请输入该备份文件对应的主密码')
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

  const isPreparingUnlock = mode === 'unlock' && (cloudLoading || biometricChecking)

  return (
    <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-between px-5 py-10 safe-pt safe-pb">
      {/* 顶部极简品牌 + 云账号胶囊 */}
      <div className="w-full max-w-sm flex flex-col items-center pt-4 space-y-4">
        <div className="flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center shadow-[0_0_32px_rgba(16,185,129,0.16)] mb-3">
            <ShieldCheck className="w-7 h-7 text-emerald-400" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">CipherVault</h1>
        </div>

        {/* 紧凑单行账号状态条 */}
        {!showCloudFirstGate && (
          <div className="w-full rounded-2xl bg-zinc-900/75 border border-zinc-800/90 px-3.5 py-2.5 flex items-center justify-between gap-2">
            {cloudUserEmail ? (
              <>
                <div className="flex items-center gap-2 min-w-0">
                  <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-mono text-zinc-200 truncate">{cloudUserEmail}</span>
                  {cloudRevision !== null && (
                    <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/25 text-emerald-300">
                      v{cloudRevision}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onRetryCloudFetch()}
                    disabled={cloudLoading}
                    title="刷新云端数据"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-40"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${cloudLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onCloudSignOut()}
                    title="退出云账号"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs text-zinc-400 min-w-0">
                  <CloudOff className="w-4 h-4 text-zinc-500 shrink-0" />
                  <span className="truncate">本地离线模式</span>
                </div>
                {isCloudConfigured && (
                  <button
                    type="button"
                    onClick={onOpenCloudAuth}
                    className="shrink-0 text-xs text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                  >
                    连接云同步
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {cloudLoadError && (
          <div className="w-full rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center justify-between gap-2">
            <span className="truncate">{cloudLoadError}</span>
            <button
              type="button"
              onClick={() => void onRetryCloudFetch()}
              className="shrink-0 underline font-medium cursor-pointer"
            >
              重试
            </button>
          </div>
        )}

        {!cryptoSupported && (
          <div className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>请通过 HTTPS 或 localhost 访问以启用 Web Crypto 加密。</span>
          </div>
        )}
      </div>

      {/* 中央主体区域 */}
      <div className="w-full max-w-sm my-auto py-6">
        {showCloudFirstGate ? (
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
            <div className="space-y-1.5 text-center">
              <h2 className="text-base font-semibold text-zinc-100">登录云账号同步密码</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                多端端到端密文同步，登录后可开启指纹 / 面容一键秒开。
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCloudAuth}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Cloud className="w-4 h-4" />
              邮箱登录 / 注册
            </button>
            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between text-xs">
              <span className="text-zinc-500">
                {hasExistingVault ? '检测到本地保险箱' : '也可以离线使用'}
              </span>
              <button
                type="button"
                onClick={() => setPreferOfflineView(true)}
                className="text-zinc-300 hover:text-emerald-300 font-medium cursor-pointer"
              >
                {hasExistingVault ? '解锁本地 →' : '本地模式 →'}
              </button>
            </div>
          </div>
        ) : isPreparingUnlock ? (
          /* 冷启动检查云端或指纹状态时短暂过渡，杜绝密码框闪现 */
          <div className="flex flex-col items-center justify-center py-12 space-y-3 text-zinc-400">
            <span className="w-7 h-7 rounded-full border-2 border-emerald-400/25 border-t-emerald-400 animate-spin" />
            <p className="text-xs">{cloudLoading ? '正在同步加密数据...' : '正在准备解锁...'}</p>
          </div>
        ) : mode === 'unlock' && unlockView === 'biometric' && biometricEnabled ? (
          /* 视图一：极简生物识别优先解锁屏（不展示主密码输入框） */
          <div className="flex flex-col items-center text-center space-y-6 py-4">
            <button
              type="button"
              disabled={!cryptoSupported || biometricBusy}
              onClick={() => void triggerBiometricUnlock({ silentCancel: true })}
              aria-label="点击验证指纹或面容解锁"
              className="group relative w-24 h-24 rounded-full bg-emerald-500/12 hover:bg-emerald-500/20 active:scale-95 border-2 border-emerald-500/45 shadow-[0_0_48px_rgba(16,185,129,0.22)] flex items-center justify-center transition cursor-pointer disabled:opacity-60"
            >
              {biometricBusy ? (
                <span className="w-9 h-9 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
              ) : (
                <Fingerprint className="w-11 h-11 text-emerald-400 group-hover:scale-105 transition" />
              )}
            </button>

            <div className="space-y-1.5">
              <p className="text-base font-medium text-zinc-100">
                {biometricBusy ? '正在验证指纹 / 面容...' : '点击验证指纹 / 面容解锁'}
              </p>
              <p className="text-xs text-zinc-500">已启用安全芯片硬件加密保护</p>
            </div>

            {error && (
              <div className="w-full rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2 text-left">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}
          </div>
        ) : mode === 'unlock' && unlockView === 'pin' && pinEnabled ? (
          /* 视图二：6 位数字 PIN 极速解锁屏 */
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
                  ? '正在验证 PIN 并解密...'
                  : pinRemainingAttempts < 5
                    ? `输入 6 位 PIN（剩余 ${pinRemainingAttempts} 次机会）`
                    : '输入 6 位快捷 PIN 解锁'
              }
            />
            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}
          </div>
        ) : (
          /* 视图三：主密码解锁 / 首次创建 / 导入备份 / 本地迁移上云 */
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5 space-y-4">
            {/* 非默认解锁模式时提供清晰的返回头部 */}
            {mode === 'import' && hasExistingVault && (
              <button
                type="button"
                onClick={() => switchMode('unlock')}
                className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                返回解锁
              </button>
            )}

            {/* 云端首次使用检测到本地旧数据时，提供一键上云引导 */}
            {isCloudMode && !hasExistingVault && hasLocalMigrationCandidate && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-emerald-200">检测到本机已有加密保险箱</span>
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'migrate' ? 'create' : 'migrate')}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-500 text-zinc-950 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  {mode === 'migrate' ? '改为新建' : '一键上云'}
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'migrate' && (
                <p className="text-xs text-zinc-300 leading-relaxed">
                  输入原本地保险箱主密码，校验无误后原样加密上传至云端。
                </p>
              )}

              {mode === 'import' && (
                <div className="space-y-2">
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
                    className="w-full rounded-xl border border-dashed border-zinc-700 hover:border-emerald-500/60 bg-zinc-950/60 px-4 py-5 text-center transition cursor-pointer"
                  >
                    <FileUp className="w-5 h-5 text-emerald-400 mx-auto mb-1.5" />
                    <p className="text-xs font-mono text-zinc-200 break-all">
                      {importedFileName || '点击选择 .vault.json 加密备份'}
                    </p>
                  </button>
                  {hasExistingVault && (
                    <p className="text-[11px] text-amber-400/90">
                      校验通过后将覆盖当前{isCloudMode ? '云端' : '本机'}保险箱数据
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-300">
                  {mode === 'create'
                    ? '设置保险箱主密码（至少 8 位）'
                    : mode === 'import'
                      ? '输入备份文件主密码'
                      : mode === 'migrate'
                        ? '输入原本地主密码'
                        : '输入保险箱主密码'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'create' ? '建议字母 + 数字 + 符号' : '输入主密码'}
                    autoFocus={mode === 'create' || (mode === 'unlock' && unlockView === 'password')}
                    autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 pl-10 pr-10 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none transition"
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
                  <div className="pt-1 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-500">熵值约 {strength.entropyBits} bits</span>
                      <span className={strength.textClass}>{strength.label}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((level) => (
                        <div
                          key={level}
                          className={`h-1 rounded-full ${
                            strength.score >= level ? strength.barClass : 'bg-zinc-800'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {mode === 'create' && (
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再次输入主密码确认"
                  autoComplete="new-password"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3.5 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none transition"
                />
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
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-semibold text-sm transition cursor-pointer flex items-center justify-center gap-2"
              >
                {busy ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-zinc-950/30 border-t-zinc-950 animate-spin" />
                    正在解密...
                  </>
                ) : mode === 'create' ? (
                  isCloudMode ? '加密初始化并同步' : '创建本地保险箱'
                ) : mode === 'migrate' ? (
                  '验证并迁移上云'
                ) : mode === 'import' ? (
                  '验证并导入恢复'
                ) : (
                  '解锁保险箱'
                )}
              </button>

              {mode === 'create' && (
                <p className="text-[11px] text-zinc-500 leading-relaxed text-center">
                  零知识加密无法找回主密码，请务必牢记并偶尔导出离线备份。
                </p>
              )}

              {mode === 'unlock' && !biometricEnabled && !pinEnabled && biometricAvailable && (
                <p className="text-[11px] text-zinc-500 text-center">
                  进入后可在「我的 → 解锁方式」开启指纹 / PIN 极速解锁
                </p>
              )}
            </form>
          </div>
        )}
      </div>

      {/* 底部极简「切换登录方式」入口 */}
      <div className="w-full max-w-sm pb-2 flex items-center justify-center">
        {!showCloudFirstGate && !isPreparingUnlock && (
          mode === 'unlock' ? (
            <button
              type="button"
              onClick={() => setMethodSheetOpen(true)}
              className="px-4 py-2 rounded-full bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <span>切换登录方式</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
            </button>
          ) : mode === 'create' ? (
            <button
              type="button"
              onClick={() => switchMode('import')}
              className="text-xs text-zinc-400 hover:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              从 .vault.json 备份恢复
            </button>
          ) : null
        )}
      </div>

      {/* 原生底部「切换登录方式」ActionSheet */}
      {methodSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setMethodSheetOpen(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-zinc-900 border-t sm:border border-zinc-800 p-4 pb-6 safe-pb space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center pb-1">
              <span className="w-10 h-1 rounded-full bg-zinc-700" />
            </div>
            <p className="text-center text-xs font-medium text-zinc-400">选择解锁方式</p>

            <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden">
              {biometricEnabled && (
                <button
                  type="button"
                  onClick={() => selectUnlockView('biometric', true)}
                  className="w-full px-4 py-3.5 flex items-center justify-between text-sm hover:bg-zinc-800/50 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 text-zinc-100">
                    <ScanFace className="w-4 h-4 text-emerald-400" />
                    指纹 / 面容解锁
                  </span>
                  {unlockView === 'biometric' && (
                    <span className="text-[11px] text-emerald-400 font-medium">当前</span>
                  )}
                </button>
              )}

              {pinEnabled && (
                <button
                  type="button"
                  onClick={() => selectUnlockView('pin')}
                  className="w-full px-4 py-3.5 flex items-center justify-between text-sm hover:bg-zinc-800/50 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 text-zinc-100">
                    <Grid3x3 className="w-4 h-4 text-sky-400" />
                    6 位数字 PIN 解锁
                  </span>
                  {unlockView === 'pin' && (
                    <span className="text-[11px] text-emerald-400 font-medium">当前</span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => selectUnlockView('password')}
                className="w-full px-4 py-3.5 flex items-center justify-between text-sm hover:bg-zinc-800/50 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 text-zinc-100">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  输入主密码解锁
                </span>
                {unlockView === 'password' && (
                  <span className="text-[11px] text-emerald-400 font-medium">当前</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMethodSheetOpen(false)
                  switchMode('import')
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between text-sm hover:bg-zinc-800/50 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 text-zinc-300">
                  <FileUp className="w-4 h-4 text-zinc-400" />
                  从 .vault.json 备份恢复
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMethodSheetOpen(false)}
              className="w-full py-3 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-sm font-medium text-zinc-200 transition cursor-pointer"
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
