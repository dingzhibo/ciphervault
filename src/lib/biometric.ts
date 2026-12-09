import { base64ToBytes, bytesToBase64, isWebCryptoSupported } from './crypto'

const BIOMETRIC_STORAGE_PREFIX = 'ciphervault.biometric.v1.'
const HKDF_INFO = 'ciphervault-biometric-wrap-v1'
const PRF_SALT_BYTES = 32
const HKDF_SALT_BYTES = 16
const IV_BYTES = 12
const CHALLENGE_BYTES = 32

const encoder = new TextEncoder()
const decoder = new TextDecoder()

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
  try {
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext,
    )
    const password = decoder.decode(plainBuffer)
    if (!password) {
      throw new Error('empty')
    }
    return password
  } catch {
    throw new Error('硬件密钥校验失败，无法解开主密码，请改用主密码手动解锁')
  }
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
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
): Promise<BiometricBindingRecord> {
  if (!masterPassword) {
    throw new Error('请先解锁保险箱再绑定指纹 / 面容解锁')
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
      // 现代浏览器（如新版 Chrome）在 create 阶段已直接返回 PRF 密钥，用户只需按 1 次指纹！
      prfKeyBytes = toCopyUint8Array(extOut.prf.results.first)
    } else if (extOut.prf?.enabled === false) {
      throw new Error(
        '当前设备浏览器或系统安全芯片暂不支持 WebAuthn PRF 硬件密钥派生，为保障零知识安全已拒绝开启（建议使用最新版 Chrome / Safari / Edge）',
      )
    } else {
      // 部分平台（如部分 Safari / Android 版本）需在 create 后执行一次 get 以提取 PRF 密钥
      prfKeyBytes = await requestPrfOutputViaGet(rawIdBytes, prfSalt, rpId)
    }

    const wrapped = await wrapMasterPasswordWithPrfKey(masterPassword, prfKeyBytes)
    const record: BiometricBindingRecord = {
      version: 1,
      credentialId: bytesToBase64(rawIdBytes),
      prfSalt: bytesToBase64(prfSalt),
      rpId,
      createdAt: new Date().toISOString(),
      ...wrapped,
    }

    saveBiometricBinding(scope, record)
    return record
  } catch (err) {
    throw formatWebAuthnError(err, '指纹 / 面容绑定')
  }
}

export async function unlockMasterPasswordWithBiometric(scope: string): Promise<string> {
  const record = loadBiometricBinding(scope)
  if (!record) {
    throw new Error('本设备尚未绑定指纹 / 面容解锁，请先用主密码进入并在设置中开启')
  }

  try {
    const credentialId = base64ToBytes(record.credentialId)
    const prfSalt = base64ToBytes(record.prfSalt)
    const prfKeyBytes = await requestPrfOutputViaGet(credentialId, prfSalt, record.rpId)
    return await unwrapMasterPasswordWithPrfKey(record, prfKeyBytes)
  } catch (err) {
    throw formatWebAuthnError(err, '指纹 / 面容验证')
  }
}
