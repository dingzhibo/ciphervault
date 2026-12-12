import { useCallback, useEffect, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { CheckCircle2, Info } from 'lucide-react'
import {
  createEmptyVaultPayload,
  type EncryptedVaultEnvelope,
  type VaultEntry,
  type VaultPayload,
} from './types/vault'
import {
  computeEnvelopeFingerprint,
  createVaultWithSession,
  decryptVault,
  decryptVaultWithDerivedSession,
  encryptVaultWithDerivedSession,
  unlockVaultAndGetSession,
  type DerivedVaultKeySession,
} from './lib/crypto'
import {
  clearCloudVaultCache,
  clearStoredVault,
  exportVaultToFile,
  loadCloudVaultCache,
  loadEncryptedVault,
  saveCloudVaultCache,
  saveEncryptedVault,
} from './lib/storage'
import { isCloudSyncConfigured, supabase } from './lib/supabase'
import {
  CloudConflictError,
  deleteCloudVault,
  fetchCloudVault,
  forceOverwriteCloudVault,
  saveCloudVault,
  type CloudSyncStatus,
  type CloudVaultRecord,
} from './lib/cloudVault'
import {
  clearBiometricBinding,
  getBiometricScope,
  isPlatformBiometricAvailable,
  loadBiometricStatus,
  registerBiometricUnlock,
  unlockSecretWithBiometric,
  type BiometricStatusInfo,
} from './lib/biometric'
import {
  clearPinBinding,
  getPinScope,
  loadPinBinding,
  PinUnlockError,
  setupPinUnlock,
  unlockSecretWithPin,
  type PinBindingRecord,
} from './lib/pinUnlock'
import { getTodayDateString } from './lib/reminder'
import {
  appendPasswordHistory,
  collectReusableBindings,
  purgeExpiredTrash,
  splitActiveAndTrash,
} from './lib/vaultLifecycle'
import {
  requestNativeReminderPermission,
  syncNativeLoginReminders,
} from './lib/localNotify'
import { LockScreen } from './components/LockScreen'
import { VaultDashboard } from './components/VaultDashboard'
import { EntryModal, type EntryFormInput } from './components/EntryModal'
import { ImportCsvModal } from './components/ImportCsvModal'
import { PasswordGeneratorModal } from './components/PasswordGeneratorModal'
import { SettingsModal } from './components/SettingsModal'
import { CloudAuthModal } from './components/CloudAuthModal'

interface ToastMessage {
  id: number
  text: string
  tone: 'success' | 'info'
}

function getDateDaysAgo(daysAgo: number): string {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  return getTodayDateString(d)
}

export function App() {
  const [cloudUser, setCloudUser] = useState<User | null>(null)
  const [cloudLoading, setCloudLoading] = useState(false)
  const [cloudLoadError, setCloudLoadError] = useState<string | null>(null)
  const [cloudRevision, setCloudRevision] = useState<number | null>(null)
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('local')
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null)
  const [conflictRecord, setConflictRecord] = useState<CloudVaultRecord | null>(null)

  const [localLegacyVaultExists, setLocalLegacyVaultExists] = useState<boolean>(
    () => loadEncryptedVault() !== null,
  )
  const [envelope, setEnvelope] = useState<EncryptedVaultEnvelope | null>(() =>
    loadEncryptedVault(),
  )
  const [fingerprint, setFingerprint] = useState<string | null>(null)
  const [payload, setPayload] = useState<VaultPayload | null>(null)
  const masterPasswordRef = useRef<string | null>(null)
  const derivedSessionRef = useRef<DerivedVaultKeySession | null>(null)
  const currentUserIdRef = useRef<string | null>(null)

  const [entryModalOpen, setEntryModalOpen] = useState(false)
  const [importCsvOpen, setImportCsvOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<VaultEntry | null>(null)
  const [generatorOpen, setGeneratorOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [cloudAuthOpen, setCloudAuthOpen] = useState(false)
  const [biometricAvailable, setBiometricAvailable] = useState(false)
  const [biometricBinding, setBiometricBinding] = useState<BiometricStatusInfo | null>(null)
  const [pinBinding, setPinBinding] = useState<PinBindingRecord | null>(() =>
    loadPinBinding(getPinScope(null)),
  )
  const [remainingLockSeconds, setRemainingLockSeconds] = useState<number | null>(null)
  const [toast, setToast] = useState<ToastMessage | null>(null)

  const toastTimerRef = useRef<number | null>(null)
  const clipboardTimerRef = useRef<number | null>(null)
  const lastActivityRef = useRef<number>(Date.now())

  const showToast = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    setToast({ id: Date.now(), text, tone })
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, 3600)
  }, [])

  // 立即锁屏并彻底清空内存中的明文数据与主密码
  const lockVault = useCallback(
    (reason?: string) => {
      masterPasswordRef.current = null
      derivedSessionRef.current = null
      setPayload(null)
      setEntryModalOpen(false)
      setImportCsvOpen(false)
      setEditingEntry(null)
      setGeneratorOpen(false)
      setSettingsOpen(false)
      setRemainingLockSeconds(null)
      if (clipboardTimerRef.current !== null) {
        window.clearTimeout(clipboardTimerRef.current)
        clipboardTimerRef.current = null
      }
      if (reason) {
        showToast(reason, 'info')
      }
    },
    [showToast],
  )

  // 从云端拉取指定用户的密文（仅登录/重试/切账号时调用）
  const loadCloudStateForUser = useCallback(async (user: User) => {
    setCloudLoading(true)
    setCloudLoadError(null)
    setConflictRecord(null)
    setSyncErrorMessage(null)

    try {
      const record = await fetchCloudVault(user.id)
      // 防止异步竞态：确认仍是当前登录用户
      if (currentUserIdRef.current !== user.id) return

      if (record) {
        setEnvelope(record.envelope)
        setCloudRevision(record.revision)
        setCloudSyncStatus('synced')
        saveCloudVaultCache(user.id, {
          envelope: record.envelope,
          revision: record.revision,
          updatedAt: record.updatedAt,
        })
      } else {
        setEnvelope(null)
        setCloudRevision(null)
        setCloudSyncStatus('synced')
      }
    } catch (err) {
      if (currentUserIdRef.current !== user.id) return
      const message = err instanceof Error ? err.message : '拉取云端密文失败'
      setCloudLoadError(message)
      setCloudSyncStatus('error')
      const cached = loadCloudVaultCache(user.id)
      if (cached) {
        setEnvelope(cached.envelope)
        setCloudRevision(cached.revision)
      } else {
        setEnvelope(null)
        setCloudRevision(null)
      }
    } finally {
      if (currentUserIdRef.current === user.id) {
        setCloudLoading(false)
      }
    }
  }, [])

  // 监听 Supabase Auth 会话生命周期
  useEffect(() => {
    if (!supabase) return

    let active = true

    const applySessionUser = (nextUser: User | null) => {
      if (!active) return
      const prevUserId = currentUserIdRef.current
      const nextUserId = nextUser?.id ?? null

      // 用户未变化时（如 token 自动刷新）绝不打断已解锁状态
      if (prevUserId === nextUserId) {
        setCloudUser(nextUser)
        return
      }

      currentUserIdRef.current = nextUserId
      setCloudUser(nextUser)
      // 切换云账号或登出时必须立即清空内存中的旧明文与主密码
      lockVault()

      if (nextUser) {
        setLocalLegacyVaultExists(loadEncryptedVault() !== null)
        void loadCloudStateForUser(nextUser)
      } else {
        const localEnv = loadEncryptedVault()
        setLocalLegacyVaultExists(localEnv !== null)
        setEnvelope(localEnv)
        setCloudRevision(null)
        setCloudLoadError(null)
        setConflictRecord(null)
        setSyncErrorMessage(null)
        setCloudSyncStatus('local')
      }
    }

    void supabase.auth.getSession().then(({ data }) => {
      applySessionUser(data.session?.user ?? null)
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      applySessionUser(session?.user ?? null)
    })

    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [loadCloudStateForUser, lockVault])

  const currentBiometricScope = getBiometricScope(cloudUser?.id ?? null)
  const currentPinScope = getPinScope(cloudUser?.id ?? null)

  // 检测设备是否支持平台指纹 / 面容 / Windows Hello
  useEffect(() => {
    let active = true
    void isPlatformBiometricAvailable().then((ok) => {
      if (active) setBiometricAvailable(ok)
    })
    return () => {
      active = false
    }
  }, [])

  // 当云账号作用域变化时，加载对应作用域的本机指纹与 PIN 绑定
  useEffect(() => {
    let active = true
    void loadBiometricStatus(currentBiometricScope).then((info) => {
      if (active) setBiometricBinding(info)
    })
    setPinBinding(loadPinBinding(currentPinScope))
    return () => {
      active = false
    }
  }, [currentBiometricScope, currentPinScope])

  // 解锁后或条目变更时，同步 Android 离线防回收定时通知
  useEffect(() => {
    if (!payload) return
    const { activeEntries } = splitActiveAndTrash(payload.entries)
    const enabled = payload.settings.enableNativeReminders !== false
    void syncNativeLoginReminders(activeEntries, enabled)
  }, [payload])

  // 计算密文短指纹
  useEffect(() => {
    let active = true
    if (!envelope) {
      setFingerprint(null)
      return
    }
    void computeEnvelopeFingerprint(envelope).then((fp) => {
      if (active) setFingerprint(fp)
    })
    return () => {
      active = false
    }
  }, [envelope])

  // 自动锁屏闲置监测
  useEffect(() => {
    if (!payload) {
      setRemainingLockSeconds(null)
      return
    }
    const autoLockMinutes = payload.settings.autoLockMinutes
    if (!autoLockMinutes || autoLockMinutes <= 0) {
      setRemainingLockSeconds(null)
      return
    }

    const totalSeconds = autoLockMinutes * 60
    lastActivityRef.current = Date.now()
    setRemainingLockSeconds(totalSeconds)

    const markActivity = () => {
      lastActivityRef.current = Date.now()
    }

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ]
    for (const evt of events) {
      window.addEventListener(evt, markActivity, { passive: true })
    }

    const interval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastActivityRef.current) / 1000)
      const left = Math.max(0, totalSeconds - elapsed)
      setRemainingLockSeconds(left)
      if (left <= 0) {
        lockVault('长时间无操作，已自动锁定并清空内存明文')
      }
    }, 1000)

    return () => {
      window.clearInterval(interval)
      for (const evt of events) {
        window.removeEventListener(evt, markActivity)
      }
    }
  }, [payload, lockVault])

  // 统一持久化：同主密码下复用 salt 与内存派生密钥（仅换新随机 IV，~3ms 极速加密）；改主密码时重算新 salt
  const persistPayload = useCallback(
    async (
      nextPayload: VaultPayload,
      overridePassword?: string,
      options?: { forceOverwrite?: boolean; overrideRevision?: number | null },
    ): Promise<EncryptedVaultEnvelope> => {
      const pwd = overridePassword ?? masterPasswordRef.current
      if (!pwd) {
        throw new Error('保险箱已锁定，请重新解锁')
      }

      let nextEnvelope: EncryptedVaultEnvelope
      const activeSession = !overridePassword ? derivedSessionRef.current : null

      if (activeSession && (!envelope || envelope.salt === activeSession.salt)) {
        nextEnvelope = await encryptVaultWithDerivedSession(nextPayload, activeSession)
      } else {
        const created = await createVaultWithSession(nextPayload, pwd)
        nextEnvelope = created.envelope
        derivedSessionRef.current = created.session
      }

      if (!cloudUser) {
        saveEncryptedVault(nextEnvelope)
        setLocalLegacyVaultExists(true)
        setEnvelope(nextEnvelope)
        setPayload(nextPayload)
        setCloudSyncStatus('local')
        return nextEnvelope
      }

      // 云端模式：先更新内存态防止用户刚刚的编辑丢失，再推送密文至 Supabase
      setPayload(nextPayload)
      setEnvelope(nextEnvelope)
      setCloudSyncStatus('syncing')
      setSyncErrorMessage(null)

      try {
        const saved = options?.forceOverwrite
          ? await forceOverwriteCloudVault(
              cloudUser.id,
              nextEnvelope,
              options.overrideRevision ?? conflictRecord?.revision ?? cloudRevision,
            )
          : await saveCloudVault(
              cloudUser.id,
              nextEnvelope,
              options?.overrideRevision !== undefined ? options.overrideRevision : cloudRevision,
            )

        setEnvelope(saved.envelope)
        setCloudRevision(saved.revision)
        setCloudSyncStatus('synced')
        setConflictRecord(null)
        saveCloudVaultCache(cloudUser.id, {
          envelope: saved.envelope,
          revision: saved.revision,
          updatedAt: saved.updatedAt,
        })
        return saved.envelope
      } catch (err) {
        if (err instanceof CloudConflictError) {
          setCloudSyncStatus('conflict')
          setConflictRecord(err.latestRecord)
          setSyncErrorMessage(err.message)
          showToast('检测到多端版本冲突，请在顶部横幅选择拉取最新版或覆盖云端', 'info')
          return nextEnvelope
        }
        const message = err instanceof Error ? err.message : '云端同步失败'
        setCloudSyncStatus('error')
        setSyncErrorMessage(message)
        showToast(`本地已加密暂存，但云端同步失败：${message}`, 'info')
        return nextEnvelope
      }
    },
    [cloudUser, cloudRevision, conflictRecord, envelope, showToast],
  )

  const handleCreateVault = async (masterPassword: string) => {
    const empty = createEmptyVaultPayload()
    const { envelope: createdEnvelope, session } = await createVaultWithSession(
      empty,
      masterPassword,
    )

    if (cloudUser) {
      const saved = await saveCloudVault(cloudUser.id, createdEnvelope, null)
      saveCloudVaultCache(cloudUser.id, {
        envelope: saved.envelope,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
      })
      masterPasswordRef.current = masterPassword
      derivedSessionRef.current = session
      setEnvelope(saved.envelope)
      setCloudRevision(saved.revision)
      setCloudSyncStatus('synced')
      setPayload(empty)
      showToast('云端加密保险箱已初始化（v1），明文仅留本地')
      return
    }

    saveEncryptedVault(createdEnvelope)
    setLocalLegacyVaultExists(true)
    masterPasswordRef.current = masterPassword
    derivedSessionRef.current = session
    setEnvelope(createdEnvelope)
    setCloudSyncStatus('local')
    setPayload(empty)
    showToast('本地保险箱已加密初始化，建议录入账号后定期导出备份')
  }

  const handleUnlockVault = async (masterPassword: string) => {
    if (!envelope) {
      throw new Error('未找到加密保险箱数据')
    }
    const { payload: decrypted, session } = await unlockVaultAndGetSession(envelope, masterPassword)
    const { entries: cleanedEntries, purgedCount } = purgeExpiredTrash(decrypted.entries)
    const nextPayload: VaultPayload =
      purgedCount > 0 ? { ...decrypted, entries: cleanedEntries } : decrypted

    masterPasswordRef.current = masterPassword
    derivedSessionRef.current = session
    setPayload(nextPayload)

    if (purgedCount > 0) {
      void persistPayload(nextPayload)
    }

    const activeCount = splitActiveAndTrash(nextPayload.entries).activeEntries.length
    showToast(
      cloudUser
        ? `已解密云端保险箱 v${cloudRevision ?? 1}（共 ${activeCount} 条活跃账号）`
        : `已解密进入本地保险箱（共 ${activeCount} 条活跃账号）`,
    )
  }

  const handleEnableBiometric = async (onStage?: (stage: string) => void) => {
    const pwd = masterPasswordRef.current
    if (!pwd) {
      throw new Error('保险箱已锁定，请先解锁后再开启指纹 / 面容解锁')
    }
    try {
      const label = cloudUser?.email ?? 'CipherVault Local'
      const record = await registerBiometricUnlock(
        currentBiometricScope,
        label,
        pwd,
        derivedSessionRef.current ?? undefined,
        onStage,
      )
      setBiometricBinding(record)
      showToast(
        record.engine === 'android-keystore'
          ? '已开启安卓原生安全芯片指纹解锁（0.1 秒离线秒弹）'
          : '已开启极速指纹 / 面容一键解锁（硬件缓存派生密钥，下次秒开）',
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : '开启指纹 / 面容解锁失败'
      showToast(message, 'info')
      throw err
    }
  }

  const handleDisableBiometric = () => {
    clearBiometricBinding(currentBiometricScope)
    setBiometricBinding(null)
    showToast('已关闭本设备指纹 / 面容解锁并清除绑定凭据', 'info')
  }

  const handleEnablePin = async (pin: string) => {
    const pwd = masterPasswordRef.current
    if (!pwd) {
      throw new Error('保险箱已锁定，请先解锁后再设置 6 位 PIN')
    }
    const record = await setupPinUnlock(currentPinScope, pin, {
      masterPassword: pwd,
      cachedSession: derivedSessionRef.current ?? undefined,
    })
    setPinBinding(record)
    showToast('已开启 6 位数字 PIN 快捷解锁（错 5 次自动熔断销毁）')
  }

  const handleDisablePin = () => {
    clearPinBinding(currentPinScope)
    setPinBinding(null)
    showToast('已关闭本设备 6 位数字 PIN 解锁', 'info')
  }

  const handleUnlockWithPin = async (pin: string) => {
    if (!envelope) {
      throw new Error('未找到加密保险箱数据')
    }

    let secret: Awaited<ReturnType<typeof unlockSecretWithPin>>['secret']
    let pinMs: number
    try {
      const unlocked = await unlockSecretWithPin(currentPinScope, pin)
      secret = unlocked.secret
      pinMs = unlocked.pinMs
      // 刷新可能已重置的 failedAttempts 状态
      setPinBinding(loadPinBinding(currentPinScope))
    } catch (err) {
      // 同步刷新最新失败次数或熔断清空状态
      setPinBinding(loadPinBinding(currentPinScope))
      if (err instanceof PinUnlockError && err.wiped) {
        showToast('PIN 输错已达上限，已自动销毁本机 PIN，请改用长主密码', 'info')
      }
      throw err
    }

    const decryptStart = performance.now()
    const formatDuration = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`)

    if (
      secret.cachedSession &&
      secret.cachedSession.salt === envelope.salt &&
      secret.cachedSession.iterations === envelope.iterations
    ) {
      try {
        const decrypted = await decryptVaultWithDerivedSession(envelope, secret.cachedSession)
        const decryptMs = Math.max(1, Math.round(performance.now() - decryptStart))
        masterPasswordRef.current = secret.masterPassword
        derivedSessionRef.current = secret.cachedSession
        setPayload(decrypted)
        showToast(
          `PIN 极速解锁（校验 ${formatDuration(pinMs)} · 解密 ${decryptMs}ms）`,
        )
        return
      } catch {
        // 缓存校验失败则回退主密码解密
      }
    }

    try {
      const { payload: decrypted, session } = await unlockVaultAndGetSession(
        envelope,
        secret.masterPassword,
      )
      const decryptMs = Math.max(1, Math.round(performance.now() - decryptStart))
      masterPasswordRef.current = secret.masterPassword
      derivedSessionRef.current = session
      setPayload(decrypted)
      showToast(`PIN 解锁成功（校验 ${formatDuration(pinMs)} · 解密 ${formatDuration(decryptMs)}）`)
    } catch {
      clearPinBinding(currentPinScope)
      setPinBinding(null)
      throw new Error(
        '保险箱主密码已在其他设备变更，已自动清除过期 PIN 绑定，请先输入新主密码进入后重新设置',
      )
    }
  }

  const handleUnlockWithBiometric = async () => {
    if (!envelope) {
      throw new Error('未找到加密保险箱数据')
    }
    const { secret, biometricMs } = await unlockSecretWithBiometric(currentBiometricScope)
    const decryptStart = performance.now()
    const formatSec = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`)

    // 极速路径：直接复用安全芯片解封出的 AES-256 派生密钥，彻底跳过 60 万次 PBKDF2
    if (
      secret.cachedSession &&
      secret.cachedSession.salt === envelope.salt &&
      secret.cachedSession.iterations === envelope.iterations
    ) {
      try {
        const decrypted = await decryptVaultWithDerivedSession(envelope, secret.cachedSession)
        const decryptMs = Math.max(1, Math.round(performance.now() - decryptStart))
        masterPasswordRef.current = secret.masterPassword
        derivedSessionRef.current = secret.cachedSession
        setPayload(decrypted)
        showToast(
          `指纹极速解锁（系统验证 ${formatSec(biometricMs)} · 本地解密 ${decryptMs}ms）`,
        )
        return
      } catch {
        // 缓存校验未通过则回退走完整主密码解密核验
      }
    }

    try {
      const { payload: decrypted, session } = await unlockVaultAndGetSession(
        envelope,
        secret.masterPassword,
      )
      const decryptMs = Math.max(1, Math.round(performance.now() - decryptStart))
      masterPasswordRef.current = secret.masterPassword
      derivedSessionRef.current = session
      setPayload(decrypted)
      showToast(
        `指纹解锁成功（系统验证 ${formatSec(biometricMs)} · 解密 ${formatSec(decryptMs)}，可在设置升级极速模式）`,
      )
    } catch {
      // 如果硬件解出的旧主密码无法解开当前云端密文，说明主密码已在其他设备变更，安全清除过期绑定
      clearBiometricBinding(currentBiometricScope)
      setBiometricBinding(null)
      throw new Error(
        '保险箱主密码已在其他设备变更，已自动清除过期指纹绑定，请先输入新主密码进入后重新开启',
      )
    }
  }

  const handleImportVault = async (
    importedEnvelope: EncryptedVaultEnvelope,
    masterPassword: string,
  ) => {
    // 强制先真实解密验证，通过后才允许覆盖本地或上传云端
    const { payload: decrypted, session } = await unlockVaultAndGetSession(
      importedEnvelope,
      masterPassword,
    )

    if (cloudUser) {
      const saved = await forceOverwriteCloudVault(
        cloudUser.id,
        importedEnvelope,
        cloudRevision,
      )
      saveCloudVaultCache(cloudUser.id, {
        envelope: saved.envelope,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
      })
      masterPasswordRef.current = masterPassword
      derivedSessionRef.current = session
      setEnvelope(saved.envelope)
      setCloudRevision(saved.revision)
      setCloudSyncStatus('synced')
      setConflictRecord(null)
      setPayload(decrypted)
      showToast(`密文校验通过，已恢复并同步 ${decrypted.entries.length} 条记录到云端 v${saved.revision}`)
      return
    }

    saveEncryptedVault(importedEnvelope)
    setLocalLegacyVaultExists(true)
    masterPasswordRef.current = masterPassword
    derivedSessionRef.current = session
    setEnvelope(importedEnvelope)
    setPayload(decrypted)
    showToast(`密文校验通过，已恢复 ${decrypted.entries.length} 条账号记录`)
  }

  const handleMigrateLocalToCloud = async (masterPassword: string) => {
    if (!cloudUser) {
      throw new Error('请先登录云端账号')
    }
    const localEnv = loadEncryptedVault()
    if (!localEnv) {
      throw new Error('未找到本机旧版保险箱数据')
    }
    const { payload: decrypted, session } = await unlockVaultAndGetSession(localEnv, masterPassword)
    const saved = await saveCloudVault(cloudUser.id, localEnv, null)
    saveCloudVaultCache(cloudUser.id, {
      envelope: saved.envelope,
      revision: saved.revision,
      updatedAt: saved.updatedAt,
    })
    masterPasswordRef.current = masterPassword
    derivedSessionRef.current = session
    setEnvelope(saved.envelope)
    setCloudRevision(saved.revision)
    setCloudSyncStatus('synced')
    setPayload(decrypted)
    showToast(`本机 ${decrypted.entries.length} 条加密账号已成功迁移上云（v${saved.revision}）`)
  }

  const handlePullCloudLatest = async () => {
    if (!cloudUser) return
    setCloudSyncStatus('syncing')
    setSyncErrorMessage(null)

    try {
      const latest = await fetchCloudVault(cloudUser.id)
      if (!latest) {
        setCloudSyncStatus('error')
        setSyncErrorMessage('云端暂未找到保险箱记录')
        showToast('云端暂未找到保险箱记录', 'info')
        return
      }

      if (latest.revision === cloudRevision && cloudSyncStatus !== 'conflict') {
        setCloudSyncStatus('synced')
        showToast(`当前已是云端最新版本（v${latest.revision}）`, 'info')
        return
      }

      saveCloudVaultCache(cloudUser.id, {
        envelope: latest.envelope,
        revision: latest.revision,
        updatedAt: latest.updatedAt,
      })
      setEnvelope(latest.envelope)
      setCloudRevision(latest.revision)
      setConflictRecord(null)

      const pwd = masterPasswordRef.current
      if (pwd) {
        try {
          const cached = derivedSessionRef.current
          let decrypted: VaultPayload
          if (
            cached &&
            cached.salt === latest.envelope.salt &&
            cached.iterations === latest.envelope.iterations
          ) {
            decrypted = await decryptVaultWithDerivedSession(latest.envelope, cached)
          } else {
            const res = await unlockVaultAndGetSession(latest.envelope, pwd)
            decrypted = res.payload
            derivedSessionRef.current = res.session
          }
          setPayload(decrypted)
          setCloudSyncStatus('synced')
          showToast(`已拉取云端最新版 v${latest.revision}（共 ${decrypted.entries.length} 条记录）`)
        } catch {
          // 另一台设备可能修改了主密码，安全退回锁屏页重新输新主密码
          setCloudSyncStatus('synced')
          lockVault('云端保险箱主密码已在其他设备变更，请使用新主密码重新解锁')
        }
      } else {
        setCloudSyncStatus('synced')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '拉取云端数据失败'
      setCloudSyncStatus('error')
      setSyncErrorMessage(message)
      showToast(`拉取失败：${message}`, 'info')
    }
  }

  const handleForcePushCloud = async () => {
    if (!cloudUser || !payload) return
    await persistPayload(payload, undefined, {
      forceOverwrite: true,
      overrideRevision: conflictRecord?.revision ?? cloudRevision,
    })
    showToast('已用当前本机版本推进版本号并覆盖云端')
  }

  const handleRetrySync = async () => {
    if (!cloudUser || !payload) return
    await persistPayload(payload)
  }

  const handleCloudSignOut = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    showToast('已退出云账号并切回本地模式', 'info')
  }

  const handleSaveEntry = async (data: EntryFormInput, editingId?: string) => {
    if (!payload) return
    const nowIso = new Date().toISOString()
    let nextEntries: VaultEntry[]

    if (editingId) {
      nextEntries = payload.entries.map((item) =>
        item.id === editingId
          ? {
              ...item,
              ...data,
              passwordHistory: appendPasswordHistory(
                item.passwordHistory,
                item.password,
                data.password,
                nowIso,
              ),
              updatedAt: nowIso,
            }
          : item,
      )
    } else {
      const created: VaultEntry = {
        ...data,
        id: globalThis.crypto.randomUUID(),
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      nextEntries = [created, ...payload.entries]
    }

    await persistPayload({
      ...payload,
      entries: nextEntries,
    })
    showToast(editingId ? `已加密更新「${data.title}」` : `已加密保存「${data.title}」`)
  }

  const handleBatchImportCsv = async (imported: VaultEntry[]) => {
    if (!payload || imported.length === 0) return
    await persistPayload({
      ...payload,
      entries: [...imported, ...payload.entries],
    })
    showToast(`已成功加密导入 ${imported.length} 条账号！请记得删除本地明文 CSV 文件`)
  }

  const handleDeleteEntry = async (id: string) => {
    if (!payload) return
    const nowIso = new Date().toISOString()
    const target = payload.entries.find((e) => e.id === id)
    await persistPayload({
      ...payload,
      entries: payload.entries.map((item) =>
        item.id === id ? { ...item, deletedAt: nowIso, updatedAt: nowIso } : item,
      ),
    })
    showToast(`「${target?.title ?? '账号'}」已移入 30 天回收站，随时可恢复`, 'info')
  }

  const handleRestoreEntry = async (id: string) => {
    if (!payload) return
    const nowIso = new Date().toISOString()
    const target = payload.entries.find((e) => e.id === id)
    await persistPayload({
      ...payload,
      entries: payload.entries.map((item) => {
        if (item.id !== id) return item
        const restored = { ...item, updatedAt: nowIso }
        delete restored.deletedAt
        return restored
      }),
    })
    showToast(`已从回收站恢复「${target?.title ?? '账号'}」`)
  }

  const handlePermanentDeleteEntry = async (id: string) => {
    if (!payload) return
    const target = payload.entries.find((e) => e.id === id)
    await persistPayload({
      ...payload,
      entries: payload.entries.filter((e) => e.id !== id),
    })
    showToast(`已永久彻底删除「${target?.title ?? '账号'}」`, 'info')
  }

  const handleEmptyTrash = async () => {
    if (!payload) return
    const { activeEntries, trashEntries } = splitActiveAndTrash(payload.entries)
    if (trashEntries.length === 0) return
    await persistPayload({
      ...payload,
      entries: activeEntries,
    })
    showToast(`已永久清空回收站（共 ${trashEntries.length} 条）`, 'info')
  }

  const handleToggleNativeReminders = async (enabled: boolean) => {
    if (!payload) return
    if (enabled) {
      const granted = await requestNativeReminderPermission()
      if (!granted) {
        showToast('未获得系统通知权限，请在手机系统应用设置中允许 CipherVault 发送通知', 'info')
        return
      }
    }
    const nextPayload: VaultPayload = {
      ...payload,
      settings: {
        ...payload.settings,
        enableNativeReminders: enabled,
      },
    }
    await persistPayload(nextPayload)
    const { activeEntries } = splitActiveAndTrash(nextPayload.entries)
    await syncNativeLoginReminders(activeEntries, enabled)
    showToast(enabled ? '已开启安卓离线防回收定时通知' : '已关闭离线防回收通知', 'info')
  }

  const handleTogglePin = async (id: string) => {
    if (!payload) return
    const nowIso = new Date().toISOString()
    await persistPayload({
      ...payload,
      entries: payload.entries.map((item) =>
        item.id === id ? { ...item, isPinned: !item.isPinned, updatedAt: nowIso } : item,
      ),
    })
  }

  const handleCheckIn = async (id: string) => {
    if (!payload) return
    const today = getTodayDateString()
    const nowIso = new Date().toISOString()
    const target = payload.entries.find((e) => e.id === id)
    await persistPayload({
      ...payload,
      entries: payload.entries.map((item) =>
        item.id === id ? { ...item, lastLoginAt: today, updatedAt: nowIso } : item,
      ),
    })
    showToast(`「${target?.title ?? '账号'}」已打卡，上次登录更新为 ${today}`)
  }

  const handleExportBackup = async () => {
    if (!payload) return
    const updatedPayload: VaultPayload = {
      ...payload,
      settings: {
        ...payload.settings,
        lastExportedAt: new Date().toISOString(),
      },
    }
    const freshEnvelope = await persistPayload(updatedPayload)
    const filename = exportVaultToFile(freshEnvelope)
    showToast(`已导出加密备份：${filename}`)
  }

  const handleUpdateAutoLock = async (minutes: number) => {
    if (!payload) return
    await persistPayload({
      ...payload,
      settings: {
        ...payload.settings,
        autoLockMinutes: minutes,
      },
    })
    showToast(minutes > 0 ? `已设为 ${minutes} 分钟无操作自动锁定` : '已关闭自动锁屏', 'info')
  }

  const handleChangeMasterPassword = async (currentPassword: string, nextPassword: string) => {
    if (!payload || !envelope) {
      throw new Error('保险箱未就绪')
    }
    await decryptVault(envelope, currentPassword)
    await persistPayload(payload, nextPassword)
    masterPasswordRef.current = nextPassword
    if (biometricBinding) {
      clearBiometricBinding(currentBiometricScope)
      setBiometricBinding(null)
    }
    if (pinBinding) {
      clearPinBinding(currentPinScope)
      setPinBinding(null)
    }
    showToast(
      cloudUser
        ? '主密码已更换并同步至云端（本机旧指纹/PIN 已自动失效，可按需重新开启）'
        : '主密码已更换并重新加密落盘',
    )
  }

  const handleResetVault = async () => {
    clearBiometricBinding(currentBiometricScope)
    setBiometricBinding(null)
    clearPinBinding(currentPinScope)
    setPinBinding(null)
    if (cloudUser) {
      await deleteCloudVault(cloudUser.id)
      clearCloudVaultCache(cloudUser.id)
      setEnvelope(null)
      setCloudRevision(null)
      setConflictRecord(null)
      setCloudSyncStatus('synced')
      lockVault('已清空云端及本机缓存中的保险箱密文')
      return
    }

    clearStoredVault()
    setLocalLegacyVaultExists(false)
    setEnvelope(null)
    lockVault('已清空本地浏览器中的保险箱数据')
  }

  const handleLoadDemoEntries = async () => {
    if (!payload) return
    const nowIso = new Date().toISOString()
    const demoEntries: VaultEntry[] = [
      {
        id: globalThis.crypto.randomUUID(),
        title: 'QQ 备用小号（示例）',
        url: 'https://im.qq.com',
        username: '1024886600',
        password: 'Demo#QQ2026!Safe',
        category: 'social',
        bindings: [
          { type: 'phone', value: '尾号 8821' },
          { type: 'email', value: 'example@gmail.com' },
        ],
        recoveryInfo: '绑定手机尾号 8821 / 辅助密保邮箱：example@gmail.com',
        notes: '示例条目：故意设为 75 天未登录，可点击下方「已登录打卡」体验防回收提醒消除。',
        lastLoginAt: getDateDaysAgo(75),
        remindDays: 60,
        isPinned: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: globalThis.crypto.randomUUID(),
        title: 'Google 主号（示例）',
        url: 'https://accounts.google.com',
        username: 'yourname@gmail.com',
        password: 'G00gle@Vault#9281',
        totpSecret: 'JBSWY3DPEHPK3PXP',
        category: 'work',
        bindings: [
          { type: 'phone', value: '尾号 8821' },
          { type: 'qq', value: '1024886600' },
        ],
        recoveryInfo: '开启 2FA 验证器 / 备用邮箱：1024886600@qq.com',
        notes: '示例条目含 2FA 动态码与结构化绑定标签，体验完可随时删除。',
        lastLoginAt: getDateDaysAgo(12),
        remindDays: 90,
        isPinned: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ]

    await persistPayload({
      ...payload,
      entries: [...demoEntries, ...payload.entries],
    })
    showToast('已写入 2 条加密示例账号，试试点一下「已登录打卡」')
  }

  const handleCopyText = useCallback(
    (value: string, label: string, isSecret = false) => {
      void navigator.clipboard
        .writeText(value)
        .then(() => {
          if (isSecret) {
            showToast(`已复制 ${label}（页面停留时 30 秒后自动清空剪贴板）`)
            if (clipboardTimerRef.current !== null) {
              window.clearTimeout(clipboardTimerRef.current)
            }
            clipboardTimerRef.current = window.setTimeout(() => {
              if (document.hasFocus()) {
                void navigator.clipboard.writeText('').catch(() => {})
              }
            }, 30_000)
          } else {
            showToast(`已复制 ${label}`)
          }
        })
        .catch(() => {
          showToast('剪贴板写入受限，请手动展开选中复制', 'info')
        })
    },
    [showToast],
  )

  return (
    <>
      {!payload ? (
        <LockScreen
          isCloudConfigured={isCloudSyncConfigured}
          cloudUserEmail={cloudUser?.email ?? null}
          cloudRevision={cloudRevision}
          cloudLoading={cloudLoading}
          cloudLoadError={cloudLoadError}
          hasExistingVault={envelope !== null}
          hasLocalMigrationCandidate={localLegacyVaultExists}
          biometricAvailable={biometricAvailable}
          biometricEnabled={biometricBinding !== null}
          pinEnabled={pinBinding !== null}
          pinRemainingAttempts={
            pinBinding ? Math.max(0, pinBinding.maxAttempts - pinBinding.failedAttempts) : 0
          }
          fingerprint={fingerprint}
          lastUpdatedAt={envelope?.updatedAt ?? null}
          onOpenCloudAuth={() => setCloudAuthOpen(true)}
          onCloudSignOut={handleCloudSignOut}
          onRetryCloudFetch={async () => {
            if (cloudUser) await loadCloudStateForUser(cloudUser)
          }}
          onCreateVault={handleCreateVault}
          onUnlockVault={handleUnlockVault}
          onUnlockWithBiometric={handleUnlockWithBiometric}
          onUnlockWithPin={handleUnlockWithPin}
          onImportVault={handleImportVault}
          onMigrateLocalToCloud={handleMigrateLocalToCloud}
        />
      ) : (
        <VaultDashboard
          payload={payload}
          fingerprint={fingerprint}
          remainingLockSeconds={remainingLockSeconds}
          isCloudConfigured={isCloudSyncConfigured}
          cloudUserEmail={cloudUser?.email ?? null}
          cloudRevision={cloudRevision}
          cloudSyncStatus={cloudSyncStatus}
          syncErrorMessage={syncErrorMessage}
          conflictRemoteRevision={conflictRecord?.revision ?? null}
          biometricAvailable={biometricAvailable}
          biometricEnabled={biometricBinding !== null}
          onLock={() => lockVault('保险箱已锁定，内存明文已清空')}
          onOpenNewEntry={() => {
            setEditingEntry(null)
            setEntryModalOpen(true)
          }}
          onOpenImportCsv={() => setImportCsvOpen(true)}
          onEditEntry={(entry) => {
            setEditingEntry(entry)
            setEntryModalOpen(true)
          }}
          onDeleteEntry={(id) => void handleDeleteEntry(id)}
          onRestoreEntry={(id) => void handleRestoreEntry(id)}
          onPermanentDeleteEntry={(id) => void handlePermanentDeleteEntry(id)}
          onEmptyTrash={() => void handleEmptyTrash()}
          onTogglePin={(id) => void handleTogglePin(id)}
          onCheckIn={(id) => void handleCheckIn(id)}
          onOpenGenerator={() => setGeneratorOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenCloudAuth={() => setCloudAuthOpen(true)}
          onEnableBiometric={handleEnableBiometric}
          onPullCloudLatest={handlePullCloudLatest}
          onForcePushCloud={handleForcePushCloud}
          onRetrySync={handleRetrySync}
          onExportBackup={handleExportBackup}
          onLoadDemoEntries={handleLoadDemoEntries}
          onCopyText={handleCopyText}
        />
      )}

      {entryModalOpen && (
        <EntryModal
          initialEntry={editingEntry}
          reusableBindings={
            payload ? collectReusableBindings(splitActiveAndTrash(payload.entries).activeEntries) : []
          }
          onClose={() => {
            setEntryModalOpen(false)
            setEditingEntry(null)
          }}
          onSave={handleSaveEntry}
        />
      )}

      {importCsvOpen && payload && (
        <ImportCsvModal
          existingEntries={splitActiveAndTrash(payload.entries).activeEntries}
          onClose={() => setImportCsvOpen(false)}
          onConfirmImport={handleBatchImportCsv}
        />
      )}

      {generatorOpen && (
        <PasswordGeneratorModal
          onClose={() => setGeneratorOpen(false)}
          onCopyText={handleCopyText}
        />
      )}

      {settingsOpen && payload && (
        <SettingsModal
          settings={payload.settings}
          fingerprint={fingerprint}
          isCloudConfigured={isCloudSyncConfigured}
          cloudUserEmail={cloudUser?.email ?? null}
          cloudRevision={cloudRevision}
          biometricAvailable={biometricAvailable}
          biometricBinding={biometricBinding}
          pinBinding={pinBinding}
          onClose={() => setSettingsOpen(false)}
          onOpenCloudAuth={() => setCloudAuthOpen(true)}
          onCloudSignOut={handleCloudSignOut}
          onPullCloudLatest={handlePullCloudLatest}
          onEnableBiometric={handleEnableBiometric}
          onDisableBiometric={handleDisableBiometric}
          onEnablePin={handleEnablePin}
          onDisablePin={handleDisablePin}
          onToggleNativeReminders={handleToggleNativeReminders}
          onUpdateAutoLock={handleUpdateAutoLock}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportVault}
          onChangeMasterPassword={handleChangeMasterPassword}
          onResetVault={handleResetVault}
        />
      )}

      {cloudAuthOpen && (
        <CloudAuthModal
          onClose={() => setCloudAuthOpen(false)}
          onAuthSuccess={(email) => showToast(`已登录云账号：${email}`)}
        />
      )}

      {/* 全局 Toast 提示 */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-[60] max-w-sm rounded-xl bg-zinc-900/95 backdrop-blur border border-zinc-700 shadow-2xl px-4 py-3 text-xs text-zinc-100 flex items-center gap-2.5">
          {toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-sky-400 shrink-0" />
          )}
          <span className="leading-snug">{toast.text}</span>
        </div>
      )}
    </>
  )
}

export default App
