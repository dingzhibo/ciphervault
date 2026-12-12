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

export type BindingType =
  | 'phone'
  | 'email'
  | 'wechat'
  | 'qq'
  | 'apple'
  | 'github'
  | 'other'

export interface BindingTypeMeta {
  id: BindingType
  label: string
  placeholder: string
  badgeClass: string
}

export const BINDING_TYPES: readonly BindingTypeMeta[] = [
  {
    id: 'phone',
    label: '绑定手机',
    placeholder: '如：手机尾号 8821',
    badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'email',
    label: '辅助邮箱',
    placeholder: '如：backup@qq.com',
    badgeClass: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  },
  {
    id: 'wechat',
    label: '微信绑定',
    placeholder: '如：微信主号扫码',
    badgeClass: 'bg-green-500/10 text-green-300 border-green-500/30',
  },
  {
    id: 'qq',
    label: 'QQ 绑定',
    placeholder: '如：QQ 1855xxxx',
    badgeClass: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30',
  },
  {
    id: 'apple',
    label: 'Apple ID',
    placeholder: '如：Apple 快捷登录',
    badgeClass: 'bg-zinc-500/15 text-zinc-200 border-zinc-500/30',
  },
  {
    id: 'github',
    label: 'GitHub 登录',
    placeholder: '如：GitHub OAuth',
    badgeClass: 'bg-violet-500/10 text-violet-300 border-violet-500/30',
  },
  {
    id: 'other',
    label: '其他绑定',
    placeholder: '如：硬件密钥 / 实名证件',
    badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  },
] as const

export const BINDING_TYPE_MAP: Record<BindingType, BindingTypeMeta> = BINDING_TYPES.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<BindingType, BindingTypeMeta>,
)

export interface AccountBinding {
  type: BindingType
  value: string
}

export interface PasswordHistoryItem {
  password: string
  changedAt: string
}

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
  /** V4 可选扩展：2FA TOTP 密钥或 otpauth://totp/... URI */
  totpSecret?: string
  /** V4 可选扩展：最近 5 次历史密码 */
  passwordHistory?: PasswordHistoryItem[]
  /** V4 可选扩展：结构化绑定媒介（手机号/邮箱/第三方登录）用于关联反查 */
  bindings?: AccountBinding[]
  /** V4 可选扩展：软删除时间戳（进入 30 天回收站） */
  deletedAt?: string
}

export interface VaultSettings {
  autoLockMinutes: number
  lastExportedAt?: string
  /** V4 可选扩展：Android 原生离线防回收本地通知开关（默认开启） */
  enableNativeReminders?: boolean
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
      enableNativeReminders: true,
    },
  }
}
