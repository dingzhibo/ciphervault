import {
  base64ToBytes,
  bytesToBase64,
  deriveVaultKeyBytes,
  isWebCryptoSupported,
  type DerivedVaultKeySession,
} from './crypto'

const PIN_STORAGE_PREFIX = 'ciphervault.pin.v1.'
export const PIN_LENGTH = 6
export const MAX_PIN_ATTEMPTS = 5
export const DEFAULT_PIN_ITERATIONS = 120_000
const SALT_BYTES = 16
const IV_BYTES = 12

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export interface PinUnlockedSecret {
  masterPassword: string
  cachedSession?: DerivedVaultKeySession
}

interface SerializedPinSecret {
  v: 1
  masterPassword: string
  cachedSession?: DerivedVaultKeySession
}

export interface PinBindingRecord {
  version: 1
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string
  iv: string
  ciphertext: string
  failedAttempts: number
  maxAttempts: number
  createdAt: string
  fastUnlockReady?: boolean
}

export class PinUnlockError extends Error {
  readonly wiped: boolean
  readonly remainingAttempts: number

  constructor(message: string, wiped: boolean, remainingAttempts: number) {
    super(message)
    this.name = 'PinUnlockError'
    this.wiped = wiped
    this.remainingAttempts = remainingAttempts
  }
}

export function isValidSixDigitPin(pin: string): boolean {
  return /^\d{6}$/.test(pin)
}

export function getPinScope(userId: string | null): string {
  return userId && userId.trim() ? `user:${userId.trim()}` : 'local'
}

function getStorageKey(scope: string): string {
  return `${PIN_STORAGE_PREFIX}${scope}`
}

export function isValidPinBinding(raw: unknown): raw is PinBindingRecord {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return (
    obj.version === 1 &&
    obj.kdf === 'PBKDF2-SHA256' &&
    typeof obj.iterations === 'number' &&
    Number.isInteger(obj.iterations) &&
    obj.iterations >= 10_000 &&
    typeof obj.salt === 'string' &&
    obj.salt.length > 0 &&
    typeof obj.iv === 'string' &&
    obj.iv.length > 0 &&
    typeof obj.ciphertext === 'string' &&
    obj.ciphertext.length > 0 &&
    typeof obj.failedAttempts === 'number' &&
    obj.failedAttempts >= 0 &&
    typeof obj.maxAttempts === 'number' &&
    obj.maxAttempts >= 1 &&
    typeof obj.createdAt === 'string'
  )
}

export function loadPinBinding(scope: string): PinBindingRecord | null {
  try {
    const raw = localStorage.getItem(getStorageKey(scope))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isValidPinBinding(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function savePinBinding(scope: string, record: PinBindingRecord): void {
  if (!isValidPinBinding(record)) {
    throw new Error('PIN 绑定数据格式无效')
  }
  localStorage.setItem(getStorageKey(scope), JSON.stringify(record))
}

export function clearPinBinding(scope: string): void {
  try {
    localStorage.removeItem(getStorageKey(scope))
  } catch {
    // ignore storage errors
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

async function importPinAesKey(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const keyBytes = await deriveVaultKeyBytes(`ciphervault-pin-v1:${pin}`, salt, iterations)
  return globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function createPinBindingRecord(
  secret: PinUnlockedSecret,
  pin: string,
  iterations: number = DEFAULT_PIN_ITERATIONS,
): Promise<PinBindingRecord> {
  if (!isValidSixDigitPin(pin)) {
    throw new Error('PIN 码必须是 6 位数字')
  }
  if (!secret.masterPassword) {
    throw new Error('主密码不能为空')
  }
  if (!isWebCryptoSupported()) {
    throw new Error('当前浏览器环境不支持 Web Crypto API')
  }

  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES))
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES))
  globalThis.crypto.getRandomValues(salt)
  globalThis.crypto.getRandomValues(iv)

  const aesKey = await importPinAesKey(pin, salt, iterations)
  const payload: SerializedPinSecret = {
    v: 1,
    masterPassword: secret.masterPassword,
    cachedSession: secret.cachedSession,
  }

  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encoder.encode(JSON.stringify(payload)),
  )

  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    failedAttempts: 0,
    maxAttempts: MAX_PIN_ATTEMPTS,
    createdAt: new Date().toISOString(),
    fastUnlockReady: Boolean(secret.cachedSession),
  }
}

export type VerifyPinOutcome =
  | {
      ok: true
      secret: PinUnlockedSecret
      resetRecord: PinBindingRecord
    }
  | {
      ok: false
      wiped: boolean
      remainingAttempts: number
      nextRecord: PinBindingRecord | null
      message: string
    }

export async function verifyPinBindingRecord(
  record: PinBindingRecord,
  pin: string,
): Promise<VerifyPinOutcome> {
  if (!isValidPinBinding(record)) {
    return {
      ok: false,
      wiped: true,
      remainingAttempts: 0,
      nextRecord: null,
      message: '本机 PIN 数据已损坏并自动清除，请使用保险箱主密码解锁',
    }
  }

  if (!isValidSixDigitPin(pin)) {
    const remaining = Math.max(0, record.maxAttempts - record.failedAttempts)
    return {
      ok: false,
      wiped: false,
      remainingAttempts: remaining,
      nextRecord: record,
      message: '请输入完整的 6 位数字 PIN 码',
    }
  }

  try {
    const salt = base64ToBytes(record.salt)
    const iv = base64ToBytes(record.iv)
    const ciphertext = base64ToBytes(record.ciphertext)
    const aesKey = await importPinAesKey(pin, salt, record.iterations)
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext,
    )

    const parsed = JSON.parse(decoder.decode(plainBuffer)) as Partial<SerializedPinSecret>
    if (parsed.v !== 1 || typeof parsed.masterPassword !== 'string' || !parsed.masterPassword) {
      throw new Error('corrupted')
    }

    return {
      ok: true,
      secret: {
        masterPassword: parsed.masterPassword,
        cachedSession: isValidDerivedSession(parsed.cachedSession)
          ? parsed.cachedSession
          : undefined,
      },
      resetRecord: {
        ...record,
        failedAttempts: 0,
      },
    }
  } catch {
    const nextFailed = record.failedAttempts + 1
    const remaining = Math.max(0, record.maxAttempts - nextFailed)

    if (remaining <= 0) {
      return {
        ok: false,
        wiped: true,
        remainingAttempts: 0,
        nextRecord: null,
        message: `PIN 连续输错 ${record.maxAttempts} 次，已触发安全熔断并自动销毁本机 PIN，请使用保险箱主密码解锁`,
      }
    }

    return {
      ok: false,
      wiped: false,
      remainingAttempts: remaining,
      nextRecord: {
        ...record,
        failedAttempts: nextFailed,
      },
      message: `PIN 码错误，还剩 ${remaining} 次尝试机会（超限将自动销毁本机 PIN）`,
    }
  }
}

export async function setupPinUnlock(
  scope: string,
  pin: string,
  secret: PinUnlockedSecret,
): Promise<PinBindingRecord> {
  const record = await createPinBindingRecord(secret, pin)
  savePinBinding(scope, record)
  return record
}

export async function unlockSecretWithPin(
  scope: string,
  pin: string,
): Promise<{ secret: PinUnlockedSecret; pinMs: number }> {
  const record = loadPinBinding(scope)
  if (!record) {
    throw new PinUnlockError('本设备尚未设置 6 位数字 PIN 解锁', true, 0)
  }

  const startedAt = performance.now()
  const outcome = await verifyPinBindingRecord(record, pin)
  const pinMs = Math.max(1, Math.round(performance.now() - startedAt))

  if (outcome.ok) {
    if (record.failedAttempts !== 0) {
      savePinBinding(scope, outcome.resetRecord)
    }
    return { secret: outcome.secret, pinMs }
  }

  if (outcome.wiped) {
    clearPinBinding(scope)
  } else if (outcome.nextRecord) {
    savePinBinding(scope, outcome.nextRecord)
  }

  throw new PinUnlockError(outcome.message, outcome.wiped, outcome.remainingAttempts)
}
