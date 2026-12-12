import type {
  AccountBinding,
  BindingType,
  EncryptedVaultEnvelope,
  PasswordHistoryItem,
  VaultEntry,
  VaultPayload,
} from '../types/vault'

export const ENVELOPE_FORMAT = 'ciphervault-v1' as const
export const DEFAULT_PBKDF2_ITERATIONS = 600_000
const MIN_PBKDF2_ITERATIONS = 10_000
const MAX_PBKDF2_ITERATIONS = 2_000_000
const SALT_BYTES = 16
const IV_BYTES = 12
const AES_KEY_BYTES = 32

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export interface DerivedVaultKeySession {
  salt: string
  iterations: number
  rawKeyBase64: string
}

export function isWebCryptoSupported(): boolean {
  return (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.subtle !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  )
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function deriveVaultKeyBytes(
  masterPassword: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!isWebCryptoSupported()) {
    throw new Error('当前浏览器环境不支持 Web Crypto API（请使用 HTTPS 或 localhost 访问）')
  }

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(masterPassword),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  )

  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    AES_KEY_BYTES * 8,
  )

  const out = new Uint8Array(new ArrayBuffer(bits.byteLength))
  out.set(new Uint8Array(bits))
  return out
}

async function importRawAesKey(rawKeyBytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (!isWebCryptoSupported()) {
    throw new Error('当前浏览器环境不支持 Web Crypto API（请使用 HTTPS 或 localhost 访问）')
  }
  if (rawKeyBytes.length !== AES_KEY_BYTES) {
    throw new Error('派生密钥长度无效')
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    rawKeyBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function validateEnvelope(raw: unknown): raw is EncryptedVaultEnvelope {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>

  if (obj.format !== ENVELOPE_FORMAT) return false
  if (obj.kdf !== 'PBKDF2-SHA256') return false
  if (obj.cipher !== 'AES-256-GCM') return false
  if (
    typeof obj.iterations !== 'number' ||
    !Number.isInteger(obj.iterations) ||
    obj.iterations < MIN_PBKDF2_ITERATIONS ||
    obj.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    return false
  }

  if (
    typeof obj.salt !== 'string' ||
    typeof obj.iv !== 'string' ||
    typeof obj.ciphertext !== 'string' ||
    typeof obj.updatedAt !== 'string'
  ) {
    return false
  }

  return obj.salt.length > 0 && obj.iv.length > 0 && obj.ciphertext.length > 0
}

function normalizePayload(raw: unknown): VaultPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('解密后的数据结构无效')
  }
  const obj = raw as Record<string, unknown>
  if (obj.schemaVersion !== 1 || !Array.isArray(obj.entries)) {
    throw new Error('不支持的保险箱数据版本或格式损坏')
  }

  const rawSettings = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Record<string, unknown>

  const autoLockMinutes =
    typeof rawSettings.autoLockMinutes === 'number' && rawSettings.autoLockMinutes >= 0
      ? rawSettings.autoLockMinutes
      : 5

  const validBindingTypes = new Set<BindingType>([
    'phone',
    'email',
    'wechat',
    'qq',
    'apple',
    'github',
    'other',
  ])

  const entries: VaultEntry[] = obj.entries.map((item) => {
    const e = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>

    const rawHistory = Array.isArray(e.passwordHistory) ? e.passwordHistory : undefined
    const passwordHistory: PasswordHistoryItem[] | undefined = rawHistory
      ? rawHistory
          .filter(
            (h): h is PasswordHistoryItem =>
              Boolean(h) &&
              typeof h === 'object' &&
              typeof (h as Record<string, unknown>).password === 'string' &&
              typeof (h as Record<string, unknown>).changedAt === 'string',
          )
          .slice(0, 10)
      : undefined

    const rawBindings = Array.isArray(e.bindings) ? e.bindings : undefined
    const bindings: AccountBinding[] | undefined = rawBindings
      ? rawBindings
          .filter(
            (b): b is AccountBinding =>
              Boolean(b) &&
              typeof b === 'object' &&
              validBindingTypes.has((b as Record<string, unknown>).type as BindingType) &&
              typeof (b as Record<string, unknown>).value === 'string' &&
              ((b as Record<string, unknown>).value as string).trim().length > 0,
          )
          .map((b) => ({ type: b.type, value: b.value.trim() }))
      : undefined

    const entry: VaultEntry = {
      id: typeof e.id === 'string' && e.id ? e.id : globalThis.crypto.randomUUID(),
      title: typeof e.title === 'string' ? e.title : '未命名账号',
      url: typeof e.url === 'string' ? e.url : '',
      username: typeof e.username === 'string' ? e.username : '',
      password: typeof e.password === 'string' ? e.password : '',
      category:
        e.category === 'social' ||
        e.category === 'work' ||
        e.category === 'dev' ||
        e.category === 'finance' ||
        e.category === 'entertainment' ||
        e.category === 'other'
          ? e.category
          : 'other',
      recoveryInfo: typeof e.recoveryInfo === 'string' ? e.recoveryInfo : '',
      notes: typeof e.notes === 'string' ? e.notes : '',
      lastLoginAt: typeof e.lastLoginAt === 'string' ? e.lastLoginAt : '',
      remindDays: typeof e.remindDays === 'number' && e.remindDays >= 0 ? e.remindDays : 0,
      isPinned: Boolean(e.isPinned),
      createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
      updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString(),
    }

    if (typeof e.totpSecret === 'string' && e.totpSecret.trim().length > 0) {
      entry.totpSecret = e.totpSecret.trim()
    }
    if (passwordHistory && passwordHistory.length > 0) {
      entry.passwordHistory = passwordHistory
    }
    if (bindings && bindings.length > 0) {
      entry.bindings = bindings
    }
    if (typeof e.deletedAt === 'string' && e.deletedAt.trim().length > 0) {
      entry.deletedAt = e.deletedAt.trim()
    }

    return entry
  })

  const settings: VaultPayload['settings'] = {
    autoLockMinutes,
    lastExportedAt:
      typeof rawSettings.lastExportedAt === 'string' ? rawSettings.lastExportedAt : undefined,
  }
  if (typeof rawSettings.enableNativeReminders === 'boolean') {
    settings.enableNativeReminders = rawSettings.enableNativeReminders
  }

  return {
    schemaVersion: 1,
    entries,
    settings,
  }
}

export async function encryptVaultWithDerivedSession(
  payload: VaultPayload,
  session: DerivedVaultKeySession,
): Promise<EncryptedVaultEnvelope> {
  if (!isWebCryptoSupported()) {
    throw new Error('当前浏览器环境不支持 Web Crypto API（请使用 HTTPS 或 localhost 访问）')
  }
  const rawKeyBytes = base64ToBytes(session.rawKeyBase64)
  const key = await importRawAesKey(rawKeyBytes)

  // 即使复用同一主密码与 salt，每次加密仍严格生成全新密码学随机 12 字节 IV
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES))
  globalThis.crypto.getRandomValues(iv)

  const plaintextBytes = encoder.encode(JSON.stringify(payload))
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintextBytes,
  )

  return {
    format: ENVELOPE_FORMAT,
    kdf: 'PBKDF2-SHA256',
    iterations: session.iterations,
    cipher: 'AES-256-GCM',
    salt: session.salt,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    updatedAt: new Date().toISOString(),
  }
}

export async function createVaultWithSession(
  payload: VaultPayload,
  masterPassword: string,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS,
): Promise<{ envelope: EncryptedVaultEnvelope; session: DerivedVaultKeySession }> {
  if (!masterPassword || masterPassword.trim().length === 0) {
    throw new Error('主密码不能为空')
  }
  if (!isWebCryptoSupported()) {
    throw new Error('当前浏览器环境不支持 Web Crypto API（请使用 HTTPS 或 localhost 访问）')
  }

  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES))
  globalThis.crypto.getRandomValues(salt)

  const rawKeyBytes = await deriveVaultKeyBytes(masterPassword, salt, iterations)
  const session: DerivedVaultKeySession = {
    salt: bytesToBase64(salt),
    iterations,
    rawKeyBase64: bytesToBase64(rawKeyBytes),
  }
  const envelope = await encryptVaultWithDerivedSession(payload, session)
  return { envelope, session }
}

export async function encryptVault(
  payload: VaultPayload,
  masterPassword: string,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS,
): Promise<EncryptedVaultEnvelope> {
  const { envelope } = await createVaultWithSession(payload, masterPassword, iterations)
  return envelope
}

export async function decryptVaultWithDerivedSession(
  envelope: EncryptedVaultEnvelope,
  session: DerivedVaultKeySession,
): Promise<VaultPayload> {
  if (!validateEnvelope(envelope)) {
    throw new Error('保险箱密文格式无效或已损坏')
  }
  if (envelope.salt !== session.salt || envelope.iterations !== session.iterations) {
    throw new Error('缓存密钥与当前密文盐值不匹配')
  }

  let iv: Uint8Array<ArrayBuffer>
  let ciphertext: Uint8Array<ArrayBuffer>
  let rawKeyBytes: Uint8Array<ArrayBuffer>
  try {
    iv = base64ToBytes(envelope.iv)
    ciphertext = base64ToBytes(envelope.ciphertext)
    rawKeyBytes = base64ToBytes(session.rawKeyBase64)
  } catch {
    throw new Error('密文编码损坏，无法解析')
  }

  if (iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error('密文参数长度不合法，可能已被篡改')
  }

  const key = await importRawAesKey(rawKeyBytes)
  let plainBuffer: ArrayBuffer
  try {
    plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext,
    )
  } catch {
    throw new Error('主密码错误，或保险箱数据已被篡改')
  }

  try {
    const parsed: unknown = JSON.parse(decoder.decode(plainBuffer))
    return normalizePayload(parsed)
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('保险箱明文内容解析失败')
  }
}

export async function unlockVaultAndGetSession(
  envelope: EncryptedVaultEnvelope,
  masterPassword: string,
): Promise<{ payload: VaultPayload; session: DerivedVaultKeySession }> {
  if (!masterPassword) {
    throw new Error('请输入主密码')
  }
  if (!validateEnvelope(envelope)) {
    throw new Error('保险箱密文格式无效或已损坏')
  }

  let salt: Uint8Array<ArrayBuffer>
  try {
    salt = base64ToBytes(envelope.salt)
  } catch {
    throw new Error('密文编码损坏，无法解析')
  }

  if (salt.length < 8) {
    throw new Error('密文参数长度不合法，可能已被篡改')
  }

  const rawKeyBytes = await deriveVaultKeyBytes(masterPassword, salt, envelope.iterations)
  const session: DerivedVaultKeySession = {
    salt: envelope.salt,
    iterations: envelope.iterations,
    rawKeyBase64: bytesToBase64(rawKeyBytes),
  }
  const payload = await decryptVaultWithDerivedSession(envelope, session)
  return { payload, session }
}

export async function decryptVault(
  envelope: EncryptedVaultEnvelope,
  masterPassword: string,
): Promise<VaultPayload> {
  const { payload } = await unlockVaultAndGetSession(envelope, masterPassword)
  return payload
}

export async function computeEnvelopeFingerprint(
  envelope: EncryptedVaultEnvelope,
): Promise<string> {
  if (!isWebCryptoSupported()) {
    return 'NO-CRYPTO'
  }
  const source = `${envelope.salt}:${envelope.iv}:${envelope.ciphertext}`
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(source))
  const hex = Array.from(new Uint8Array(digest).slice(0, 4))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('')
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`
}
