export type CategoryId =
  | 'social'
  | 'work'
  | 'dev'
  | 'finance'
  | 'entertainment'
  | 'other'

export interface CategoryMeta {
  id: CategoryId
  label: string
  badgeClass: string
  dotClass: string
}

export const CATEGORIES: readonly CategoryMeta[] = [
  {
    id: 'social',
    label: '社交账号',
    badgeClass: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
    dotClass: 'bg-sky-400',
  },
  {
    id: 'work',
    label: '办公邮箱',
    badgeClass: 'bg-violet-500/10 text-violet-300 border-violet-500/25',
    dotClass: 'bg-violet-400',
  },
  {
    id: 'dev',
    label: '开发运维',
    badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    dotClass: 'bg-emerald-400',
  },
  {
    id: 'finance',
    label: '金融支付',
    badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    dotClass: 'bg-amber-400',
  },
  {
    id: 'entertainment',
    label: '游戏影音',
    badgeClass: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    dotClass: 'bg-rose-400',
  },
  {
    id: 'other',
    label: '其他平台',
    badgeClass: 'bg-zinc-500/10 text-zinc-300 border-zinc-500/25',
    dotClass: 'bg-zinc-400',
  },
] as const

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<CategoryId, CategoryMeta>,
)

export const REMIND_OPTIONS = [
  { value: 0, label: '不开启提醒' },
  { value: 30, label: '每 30 天提醒一次' },
  { value: 60, label: '每 60 天提醒一次（推荐 QQ）' },
  { value: 90, label: '每 90 天提醒一次（推荐 Google）' },
  { value: 180, label: '每 180 天提醒一次' },
  { value: 365, label: '每 365 天提醒一次' },
] as const

export const AUTO_LOCK_OPTIONS = [
  { value: 1, label: '1 分钟无操作锁定' },
  { value: 5, label: '5 分钟无操作锁定（推荐）' },
  { value: 15, label: '15 分钟无操作锁定' },
  { value: 30, label: '30 分钟无操作锁定' },
  { value: 0, label: '关闭自动锁定' },
] as const

export interface VaultEntry {
  id: string
  title: string
  url: string
  username: string
  password: string
  category: CategoryId
  recoveryInfo: string
  notes: string
  lastLoginAt: string
  remindDays: number
  isPinned: boolean
  createdAt: string
  updatedAt: string
}

export interface VaultSettings {
  autoLockMinutes: number
  lastExportedAt?: string
}

export interface VaultPayload {
  schemaVersion: 1
  entries: VaultEntry[]
  settings: VaultSettings
}

export interface EncryptedVaultEnvelope {
  format: 'ciphervault-v1'
  kdf: 'PBKDF2-SHA256'
  iterations: number
  cipher: 'AES-256-GCM'
  salt: string
  iv: string
  ciphertext: string
  updatedAt: string
}

export function createEmptyVaultPayload(): VaultPayload {
  return {
    schemaVersion: 1,
    entries: [],
    settings: {
      autoLockMinutes: 5,
    },
  }
}
