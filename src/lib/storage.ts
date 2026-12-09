import type { EncryptedVaultEnvelope } from '../types/vault'
import { validateEnvelope } from './crypto'

export const STORAGE_KEY = 'ciphervault.encrypted.envelope.v1'
const CLOUD_CACHE_PREFIX = 'ciphervault.cloud.cache.v1.'

export interface CachedCloudVault {
  envelope: EncryptedVaultEnvelope
  revision: number
  updatedAt: string
}

export function saveCloudVaultCache(userId: string, record: CachedCloudVault): void {
  if (!userId) return
  try {
    localStorage.setItem(`${CLOUD_CACHE_PREFIX}${userId}`, JSON.stringify(record))
  } catch {
    // 本地缓存失败不阻断云端主链路
  }
}

export function loadCloudVaultCache(userId: string): CachedCloudVault | null {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(`${CLOUD_CACHE_PREFIX}${userId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CachedCloudVault>
    if (
      !parsed ||
      !validateEnvelope(parsed.envelope) ||
      typeof parsed.revision !== 'number' ||
      typeof parsed.updatedAt !== 'string'
    ) {
      return null
    }
    return {
      envelope: parsed.envelope,
      revision: parsed.revision,
      updatedAt: parsed.updatedAt,
    }
  } catch {
    return null
  }
}

export function clearCloudVaultCache(userId: string): void {
  if (!userId) return
  try {
    localStorage.removeItem(`${CLOUD_CACHE_PREFIX}${userId}`)
  } catch {
    // ignore
  }
}

export function hasStoredVault(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null
  } catch {
    return false
  }
}

export function loadEncryptedVault(): EncryptedVaultEnvelope | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!validateEnvelope(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

export function saveEncryptedVault(envelope: EncryptedVaultEnvelope): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(envelope))
}

export function clearStoredVault(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export function parseVaultBackupText(text: string): EncryptedVaultEnvelope {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('文件不是有效的 JSON 格式，请选择正确的 .vault.json 加密备份文件')
  }
  if (!validateEnvelope(parsed)) {
    throw new Error('该文件不是有效的 CipherVault 加密备份文件（格式校验未通过）')
  }
  return parsed
}

function formatBackupTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

export function exportVaultToFile(envelope: EncryptedVaultEnvelope): string {
  const filename = `ciphervault-backup-${formatBackupTimestamp(new Date())}.vault.json`
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  return filename
}
