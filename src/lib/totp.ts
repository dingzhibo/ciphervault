import { isWebCryptoSupported } from './crypto'

export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512'

export interface ParsedTotpConfig {
  secret: string
  algorithm: TotpAlgorithm
  digits: number
  period: number
  issuer?: string
  accountName?: string
}

export interface TotpCodeResult {
  code: string
  formattedCode: string
  remainingSeconds: number
  period: number
  issuer?: string
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function cleanBase32Secret(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase()
}

export function base32ToBytes(raw: string): Uint8Array<ArrayBuffer> {
  const cleaned = cleanBase32Secret(raw).replace(/=+$/g, '')
  if (!cleaned) {
    throw new Error('2FA 密钥不能为空')
  }

  let bits = 0
  let value = 0
  const out: number[] = []

  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i])
    if (idx === -1) {
      throw new Error(`2FA 密钥包含非法 Base32 字符「${cleaned[i]}」`)
    }
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out.push((value >>> bits) & 0xff)
    }
  }

  if (out.length === 0) {
    throw new Error('2FA 密钥长度过短')
  }

  const buffer = new ArrayBuffer(out.length)
  const bytes = new Uint8Array(buffer)
  bytes.set(out)
  return bytes
}

function normalizeAlgorithm(raw: string | null): TotpAlgorithm {
  const upper = (raw ?? 'SHA1').toUpperCase().replace('-', '')
  if (upper === 'SHA256') return 'SHA-256'
  if (upper === 'SHA512') return 'SHA-512'
  return 'SHA-1'
}

export function parseTotpInput(input: string): ParsedTotpConfig {
  const trimmed = input.trim()
  if (!trimmed) {
    throw new Error('请输入 2FA 密钥或 otpauth:// 链接')
  }

  if (/^otpauth:\/\//i.test(trimmed)) {
    let parsed: URL
    try {
      parsed = new URL(trimmed)
    } catch {
      throw new Error('otpauth:// 链接格式无效')
    }
    if (parsed.hostname.toLowerCase() !== 'totp') {
      throw new Error('目前仅支持标准 TOTP（基于时间）2FA 链接')
    }
    const secret = cleanBase32Secret(parsed.searchParams.get('secret') ?? '')
    if (!secret) {
      throw new Error('otpauth:// 链接中缺少 secret 参数')
    }
    // 验证 Base32 合法性
    base32ToBytes(secret)

    const digitsParam = Number(parsed.searchParams.get('digits') ?? '6')
    const periodParam = Number(parsed.searchParams.get('period') ?? '30')
    const digits = digitsParam === 8 ? 8 : 6
    const period =
      Number.isFinite(periodParam) && periodParam >= 10 && periodParam <= 120
        ? Math.floor(periodParam)
        : 30

    let rawLabel = ''
    try {
      rawLabel = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')).trim()
    } catch {
      rawLabel = parsed.pathname.replace(/^\/+/, '').trim()
    }

    let labelIssuer: string | undefined
    let accountName: string | undefined
    if (rawLabel) {
      const colonIdx = rawLabel.indexOf(':')
      if (colonIdx !== -1) {
        labelIssuer = rawLabel.slice(0, colonIdx).trim() || undefined
        accountName = rawLabel.slice(colonIdx + 1).trim() || undefined
      } else {
        accountName = rawLabel
      }
    }

    const issuer = parsed.searchParams.get('issuer')?.trim() || labelIssuer || undefined

    return {
      secret,
      algorithm: normalizeAlgorithm(parsed.searchParams.get('algorithm')),
      digits,
      period,
      issuer,
      accountName,
    }
  }

  const secret = cleanBase32Secret(trimmed)
  base32ToBytes(secret)
  return {
    secret,
    algorithm: 'SHA-1',
    digits: 6,
    period: 30,
  }
}

export function isValidTotpInput(input: string): boolean {
  try {
    parseTotpInput(input)
    return true
  } catch {
    return false
  }
}

export function formatTotpCode(code: string): string {
  if (code.length === 6) {
    return `${code.slice(0, 3)} ${code.slice(3)}`
  }
  if (code.length === 8) {
    return `${code.slice(0, 4)} ${code.slice(4)}`
  }
  return code
}

export async function generateTotpCode(
  input: string,
  timestampMs: number = Date.now(),
): Promise<TotpCodeResult> {
  if (!isWebCryptoSupported()) {
    throw new Error('当前环境不支持 Web Crypto API，无法计算 2FA 验证码')
  }

  const config = parseTotpInput(input)
  const secretBytes = base32ToBytes(config.secret)

  const epochSeconds = Math.floor(timestampMs / 1000)
  const counter = Math.floor(epochSeconds / config.period)
  const remainingSeconds = config.period - (epochSeconds % config.period)

  // 8 字节大端序时间步计数器（RFC 4226 / RFC 6238）
  const counterBuffer = new ArrayBuffer(8)
  const counterView = new DataView(counterBuffer)
  const high = Math.floor(counter / 0x100000000)
  const low = counter >>> 0
  counterView.setUint32(0, high, false)
  counterView.setUint32(4, low, false)

  const hmacKey = await globalThis.crypto.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HMAC', hash: { name: config.algorithm } },
    false,
    ['sign'],
  )

  const signature = new Uint8Array(
    await globalThis.crypto.subtle.sign('HMAC', hmacKey, counterBuffer),
  )

  const offset = signature[signature.length - 1] & 0x0f
  const binaryCode =
    ((signature[offset] & 0x7f) << 24) |
    ((signature[offset + 1] & 0xff) << 16) |
    ((signature[offset + 2] & 0xff) << 8) |
    (signature[offset + 3] & 0xff)

  const modulo = 10 ** config.digits
  const code = String(binaryCode % modulo).padStart(config.digits, '0')

  return {
    code,
    formattedCode: formatTotpCode(code),
    remainingSeconds,
    period: config.period,
    issuer: config.issuer,
  }
}
