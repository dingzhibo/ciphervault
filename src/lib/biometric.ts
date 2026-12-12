import { Capacitor, registerPlugin } from '@capacitor/core'
import {
  base64ToBytes,
  bytesToBase64,
  isWebCryptoSupported,
  type DerivedVaultKeySession,
} from './crypto'

const BIOMETRIC_STORAGE_PREFIX = 'ciphervault.biometric.v1.'
const HKDF_INFO = 'ciphervault-biometric-wrap-v1'
const PRF_SALT_BYTES = 32
const HKDF_SALT_BYTES = 16
const IV_BYTES = 12
const CHALLENGE_BYTES = 32

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export interface NativeBiometricPluginInterface {
  isAvailable(): Promise<{ available: boolean; statusCode?: number }>
  hasSecret(options: { scope: string }): Promise<{ exists: boolean; createdAt?: string }>
  saveSecret(options: {
    scope: string
    secret: string
    title?: string
    subtitle?: string
  }): Promise<{ createdAt: string }>
  getSecret(options: {
    scope: string
    title?: string
    subtitle?: string
  }): Promise<{ secret: string }>
  deleteSecret(options: { scope: string }): Promise<void>
}

const NativeBiometric = registerPlugin<NativeBiometricPluginInterface>('NativeBiometric')

export type BiometricEngine = 'android-keystore' | 'webauthn-prf'

export interface WrappedMasterSecret {
  hkdfSalt: string
  iv: string
  wrappedMasterPassword: string
}

export interface BiometricBindingRecord extends WrappedMasterSecret {
  version: 1
  credentialId: string
  prfSalt: string
  rpId: string
  createdAt: string
  fastUnlockReady?: boolean
}

export interface BiometricStatusInfo {
  engine: BiometricEngine
  createdAt: string
  fastUnlockReady: boolean
}

export interface BiometricUnlockedSecret {
  masterPassword: string
  cachedSession?: DerivedVaultKeySession
}

interface SerializedBiometricSecretV2 {
  v: 2
  masterPassword: string
  cachedSession?: DerivedVaultKeySession
}

interface PrfEvalInput {
  first: Uint8Array<ArrayBuffer>
}

interface PrfExtensionClientInput {
  prf?: {
    eval?: PrfEvalInput
  }
}

interface PrfExtensionClientOutput {
  prf?: {
    enabled?: boolean
    results?: {
      first?: ArrayBuffer
    }
  }
}

export function isNativeAndroidBiometricRuntime(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable('NativeBiometric')
    )
  } catch {
    return false
  }
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(length))
  globalThis.crypto.getRandomValues(bytes)
  return bytes
}

export function getBiometricScope(userId: string | null): string {
  return userId && userId.trim() ? `user:${userId.trim()}` : 'local'
}

function getStorageKey(scope: string): string {
  return `${BIOMETRIC_STORAGE_PREFIX}${scope}`
}

export function isValidBiometricBinding(raw: unknown): raw is BiometricBindingRecord {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return (
    obj.version === 1 &&
    typeof obj.credentialId === 'string' &&
    obj.credentialId.length > 0 &&
    typeof obj.prfSalt === 'string' &&
    obj.prfSalt.length > 0 &&
    typeof obj.hkdfSalt === 'string' &&
    obj.hkdfSalt.length > 0 &&
    typeof obj.iv === 'string' &&
    obj.iv.length > 0 &&
    typeof obj.wrappedMasterPassword === 'string' &&
    obj.wrappedMasterPassword.length > 0 &&
    typeof obj.rpId === 'string' &&
    obj.rpId.length > 0 &&
    typeof obj.createdAt === 'string'
  )
}

export function loadBiometricBinding(scope: string): BiometricBindingRecord | null {
  try {
    const raw = localStorage.getItem(getStorageKey(scope))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isValidBiometricBinding(parsed) ? parsed : null
  } catch {
    return null
  }
}

export async function loadBiometricStatus(scope: string): Promise<BiometricStatusInfo | null> {
  if (isNativeAndroidBiometricRuntime()) {
    try {
      const res = await NativeBiometric.hasSecret({ scope })
      if (!res.exists) return null
      return {
        engine: 'android-keystore',
        createdAt: res.createdAt || new Date().toISOString(),
        fastUnlockReady: true,
      }
    } catch {
      return null
    }
  }

  const webRecord = loadBiometricBinding(scope)
  if (!webRecord) return null
  return {
    engine: 'webauthn-prf',
    createdAt: webRecord.createdAt,
    fastUnlockReady: Boolean(webRecord.fastUnlockReady),
  }
}

export function saveBiometricBinding(scope: string, record: BiometricBindingRecord): void {
  if (!isValidBiometricBinding(record)) {
    throw new Error('生物识别绑定数据结构不合法')
  }
  localStorage.setItem(getStorageKey(scope), JSON.stringify(record))
}

export function clearBiometricBinding(scope: string): void {
  try {
    localStorage.removeItem(getStorageKey(scope))
  } catch {
    // ignore storage access errors
  }
  if (isNativeAndroidBiometricRuntime()) {
    void NativeBiometric.deleteSecret({ scope }).catch(() => {})
  }
}

function isValidDerivedSession(raw: unknown): raw is DerivedVaultKeySession {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return (
    typeof obj.salt === 'string' &&
    obj.salt.length > 0 &&
    typeof obj.iterations === 'number' &&
    Number.isInteger(obj.iterations) &&
    obj.iterations >= 10_000 &&
    typeof obj.rawKeyBase64 === 'string' &&
    obj.rawKeyBase64.length > 0
  )
}

export function serializeBiometricSecret(secret: BiometricUnlockedSecret): string {
  if (!secret.masterPassword) {
    throw new Error('主密码不能为空')
  }
  const payload: SerializedBiometricSecretV2 = {
    v: 2,
    masterPassword: secret.masterPassword,
    cachedSession: secret.cachedSession,
  }
  return JSON.stringify(payload)
}

export function deserializeBiometricSecret(plainText: string): BiometricUnlockedSecret {
  if (!plainText) {
    throw new Error('生物识别解密结果为空')
  }
  try {
    const parsed: unknown = JSON.parse(plainText)
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).v === 2 &&
      typeof (parsed as Record<string, unknown>).masterPassword === 'string'
    ) {
      const obj = parsed as SerializedBiometricSecretV2
      return {
        masterPassword: obj.masterPassword,
        cachedSession: isValidDerivedSession(obj.cachedSession) ? obj.cachedSession : undefined,
      }
    }
  } catch {
    // 非 JSON 说明是旧版纯字符串主密码格式，直接兼容返回
  }

  return {
    masterPassword: plainText,
  }
}

async function deriveWrappingAesKey(
  prfKeyBytes: Uint8Array<ArrayBuffer>,
  hkdfSalt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  if (!isWebCryptoSupported()) {
    throw new Error('当前浏览器环境不支持 Web Crypto API')
  }
  if (prfKeyBytes.length < 16) {
    throw new Error('硬件派生密钥长度不足，已拒绝操作')
  }

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    prfKeyBytes,
    { name: 'HKDF' },
    false,
    ['deriveKey'],
  )

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: hkdfSalt,
      info: encoder.encode(HKDF_INFO),
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function wrapMasterPasswordWithPrfKey(
  masterPassword: string,
  prfKeyBytes: Uint8Array<ArrayBuffer>,
): Promise<WrappedMasterSecret> {
  if (!masterPassword) {
    throw new Error('主密码不能为空')
  }

  const hkdfSalt = randomBytes(HKDF_SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const aesKey = await deriveWrappingAesKey(prfKeyBytes, hkdfSalt)
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encoder.encode(masterPassword),
  )

  return {
    hkdfSalt: bytesToBase64(hkdfSalt),
    iv: bytesToBase64(iv),
    wrappedMasterPassword: bytesToBase64(new Uint8Array(encrypted)),
  }
}

export async function unwrapMasterPasswordWithPrfKey(
  wrapped: WrappedMasterSecret,
  prfKeyBytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const secret = await unwrapBiometricSecretWithPrfKey(wrapped, prfKeyBytes)
  return secret.masterPassword
}

export async function wrapBiometricSecretWithPrfKey(
  secret: BiometricUnlockedSecret,
  prfKeyBytes: Uint8Array<ArrayBuffer>,
): Promise<WrappedMasterSecret> {
  return wrapMasterPasswordWithPrfKey(serializeBiometricSecret(secret), prfKeyBytes)
}

export async function unwrapBiometricSecretWithPrfKey(
  wrapped: WrappedMasterSecret,
  prfKeyBytes: Uint8Array<ArrayBuffer>,
): Promise<BiometricUnlockedSecret> {
  let hkdfSalt: Uint8Array<ArrayBuffer>
  let iv: Uint8Array<ArrayBuffer>
  let ciphertext: Uint8Array<ArrayBuffer>
  try {
    hkdfSalt = base64ToBytes(wrapped.hkdfSalt)
    iv = base64ToBytes(wrapped.iv)
    ciphertext = base64ToBytes(wrapped.wrappedMasterPassword)
  } catch {
    throw new Error('本机生物识别凭据数据已损坏，请改用主密码解锁后重新绑定')
  }

  if (iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error('本机生物识别凭据格式异常，请改用主密码解锁后重新绑定')
  }

  const aesKey = await deriveWrappingAesKey(prfKeyBytes, hkdfSalt)
  let plainText: string
  try {
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext,
    )
    plainText = decoder.decode(plainBuffer)
    if (!plainText) {
      throw new Error('empty')
    }
  } catch {
    throw new Error('硬件密钥校验失败，无法解开主密码，请改用主密码手动解锁')
  }

  return deserializeBiometricSecret(plainText)
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (isNativeAndroidBiometricRuntime()) {
    try {
      const res = await NativeBiometric.isAvailable()
      return Boolean(res.available)
    } catch {
      return false
    }
  }

  if (typeof window === 'undefined' || !isWebCryptoSupported()) {
    return false
  }
  if (
    typeof window.PublicKeyCredential === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.credentials ||
    typeof navigator.credentials.create !== 'function' ||
    typeof navigator.credentials.get !== 'function'
  ) {
    return false
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

function formatWebAuthnError(err: unknown, actionLabel: string): Error {
  if (err instanceof Error) {
    if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
      return new Error(`已取消${actionLabel}，请重试或改用主密码`)
    }
    if (err.name === 'SecurityError') {
      return new Error('当前访问域名不支持 WebAuthn，请确认通过 HTTPS 或 localhost 访问')
    }
    if (err.name === 'InvalidStateError') {
      return new Error('本设备已存在同名生物识别凭据，请先关闭后重新开启')
    }
    return err
  }
  return new Error(`${actionLabel}失败，请改用主密码`)
}

function toCopyUint8Array(buffer: ArrayBuffer): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(buffer.byteLength))
  copy.set(new Uint8Array(buffer))
  return copy
}

async function requestPrfOutputViaGet(
  credentialId: Uint8Array<ArrayBuffer>,
  prfSalt: Uint8Array<ArrayBuffer>,
  rpId: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const extensions: PrfExtensionClientInput = {
    prf: {
      eval: { first: prfSalt },
    },
  }

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(CHALLENGE_BYTES),
      rpId,
      allowCredentials: [
        {
          id: credentialId,
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
      extensions: extensions as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null

  if (!assertion) {
    throw new Error('未获取到系统指纹 / 面容验证结果')
  }

  const extOut = assertion.getClientExtensionResults() as PrfExtensionClientOutput
  const prfBuffer = extOut.prf?.results?.first
  if (!prfBuffer || prfBuffer.byteLength < 16) {
    throw new Error(
      '当前设备浏览器或系统安全芯片暂不支持 WebAuthn PRF 硬件密钥派生，为保障零知识安全已拒绝开启（建议使用最新版 Chrome / Safari / Edge）',
    )
  }

  return toCopyUint8Array(prfBuffer)
}

export async function registerBiometricUnlock(
  scope: string,
  userLabel: string,
  masterPassword: string,
  cachedSession?: DerivedVaultKeySession,
  onStage?: (stage: string) => void,
): Promise<BiometricStatusInfo> {
  if (!masterPassword) {
    throw new Error('请先解锁保险箱再绑定指纹 / 面容解锁')
  }

  // Android 原生 APK 路径：直接调用 AndroidKeyStore + BiometricPrompt（0.1 秒纯离线硬件加密）
  if (isNativeAndroidBiometricRuntime()) {
    onStage?.('请按指纹 / 面容完成安全芯片硬件绑定...')
    const serialized = serializeBiometricSecret({ masterPassword, cachedSession })
    const res = await NativeBiometric.saveSecret({
      scope,
      secret: serialized,
      title: '开启原生指纹一键解锁',
      subtitle: '通过手机安全芯片离线加密封装保险箱密钥',
    })
    return {
      engine: 'android-keystore',
      createdAt: res.createdAt || new Date().toISOString(),
      fastUnlockReady: Boolean(cachedSession),
    }
  }

  const available = await isPlatformBiometricAvailable()
  if (!available) {
    throw new Error('当前设备未检测到可用的指纹 / 面容 / Windows Hello 平台认证器')
  }

  const rpId = window.location.hostname
  const prfSalt = randomBytes(PRF_SALT_BYTES)
  const userIdHash = await globalThis.crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`ciphervault:${scope}:${Date.now()}`),
  )
  const userIdBytes = toCopyUint8Array(userIdHash)

  const createExtensions: PrfExtensionClientInput = {
    prf: {
      eval: { first: prfSalt },
    },
  }

  try {
    onStage?.('1/2 请在系统弹窗确认指纹 / 面容...')
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(CHALLENGE_BYTES),
        rp: {
          name: 'CipherVault',
          id: rpId,
        },
        user: {
          id: userIdBytes,
          name: userLabel || 'CipherVault User',
          displayName: userLabel || 'CipherVault User',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60_000,
        attestation: 'none',
        extensions: createExtensions as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null

    if (!credential) {
      throw new Error('未能创建本机生物识别硬件凭据')
    }

    const rawIdBytes = toCopyUint8Array(credential.rawId)
    const extOut = credential.getClientExtensionResults() as PrfExtensionClientOutput

    let prfKeyBytes: Uint8Array<ArrayBuffer>
    if (extOut.prf?.results?.first && extOut.prf.results.first.byteLength >= 16) {
      prfKeyBytes = toCopyUint8Array(extOut.prf.results.first)
    } else if (extOut.prf?.enabled === false) {
      throw new Error(
        '当前设备浏览器或系统安全芯片暂不支持 WebAuthn PRF 硬件密钥派生，为保障零知识安全已拒绝开启（建议使用最新版 Chrome / Safari / Edge）',
      )
    } else {
      onStage?.('2/2 请再次确认指纹以完成极速密钥绑定...')
      prfKeyBytes = await requestPrfOutputViaGet(rawIdBytes, prfSalt, rpId)
    }

    onStage?.('正在硬件加密封装...')
    const wrapped = await wrapBiometricSecretWithPrfKey(
      { masterPassword, cachedSession },
      prfKeyBytes,
    )
    const createdAt = new Date().toISOString()
    const record: BiometricBindingRecord = {
      version: 1,
      credentialId: bytesToBase64(rawIdBytes),
      prfSalt: bytesToBase64(prfSalt),
      rpId,
      createdAt,
      fastUnlockReady: Boolean(cachedSession),
      ...wrapped,
    }

    saveBiometricBinding(scope, record)
    return {
      engine: 'webauthn-prf',
      createdAt,
      fastUnlockReady: Boolean(cachedSession),
    }
  } catch (err) {
    throw formatWebAuthnError(err, '指纹 / 面容绑定')
  }
}

export async function unlockSecretWithBiometric(
  scope: string,
): Promise<{ secret: BiometricUnlockedSecret; biometricMs: number }> {
  const startedAt = performance.now()

  // Android 原生 APK 路径：0.1 秒秒弹原生 BiometricPrompt 并经安全芯片解密
  if (isNativeAndroidBiometricRuntime()) {
    const res = await NativeBiometric.getSecret({
      scope,
      title: '指纹解锁 CipherVault',
      subtitle: '验证手机指纹 / 面容以极速进入保险箱',
    })
    return {
      secret: deserializeBiometricSecret(res.secret),
      biometricMs: Math.max(1, Math.round(performance.now() - startedAt)),
    }
  }

  const record = loadBiometricBinding(scope)
  if (!record) {
    throw new Error('本设备尚未绑定指纹 / 面容解锁，请先用主密码进入并在设置中开启')
  }

  try {
    const credentialId = base64ToBytes(record.credentialId)
    const prfSalt = base64ToBytes(record.prfSalt)
    const prfKeyBytes = await requestPrfOutputViaGet(credentialId, prfSalt, record.rpId)
    const secret = await unwrapBiometricSecretWithPrfKey(record, prfKeyBytes)
    return {
      secret,
      biometricMs: Math.max(1, Math.round(performance.now() - startedAt)),
    }
  } catch (err) {
    throw formatWebAuthnError(err, '指纹 / 面容验证')
  }
}

export async function unlockMasterPasswordWithBiometric(scope: string): Promise<string> {
  const { secret } = await unlockSecretWithBiometric(scope)
  return secret.masterPassword
}
