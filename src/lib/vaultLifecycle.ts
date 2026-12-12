import type {
  AccountBinding,
  BindingType,
  PasswordHistoryItem,
  VaultEntry,
} from '../types/vault'
import { getReminderStatus, getTodayDateString } from './reminder'

export const MAX_PASSWORD_HISTORY = 5
export const TRASH_RETENTION_DAYS = 30
const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * 修改密码时将旧密码自动归档至历史记录头部（最多保留 5 条，忽略空密码或无变化保存）。
 */
export function appendPasswordHistory(
  existing: PasswordHistoryItem[] | undefined,
  previousPassword: string,
  nextPassword: string,
  changedAtIso: string = new Date().toISOString(),
): PasswordHistoryItem[] | undefined {
  const base = existing ? [...existing] : []
  if (!previousPassword || previousPassword === nextPassword) {
    return base.length > 0 ? base.slice(0, MAX_PASSWORD_HISTORY) : undefined
  }
  return [{ password: previousPassword, changedAt: changedAtIso }, ...base].slice(
    0,
    MAX_PASSWORD_HISTORY,
  )
}

export function isEntryInTrash(entry: VaultEntry): boolean {
  return Boolean(entry.deletedAt && entry.deletedAt.trim().length > 0)
}

export function splitActiveAndTrash(entries: VaultEntry[]): {
  activeEntries: VaultEntry[]
  trashEntries: VaultEntry[]
} {
  const activeEntries: VaultEntry[] = []
  const trashEntries: VaultEntry[] = []
  for (const entry of entries) {
    if (isEntryInTrash(entry)) {
      trashEntries.push(entry)
    } else {
      activeEntries.push(entry)
    }
  }
  trashEntries.sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
  return { activeEntries, trashEntries }
}

export function getTrashRemainingDays(
  deletedAt: string,
  nowMs: number = Date.now(),
): number {
  const deletedMs = Date.parse(deletedAt)
  if (Number.isNaN(deletedMs)) return TRASH_RETENTION_DAYS
  const elapsedDays = Math.floor(Math.max(0, nowMs - deletedMs) / MS_PER_DAY)
  return Math.max(0, TRASH_RETENTION_DAYS - elapsedDays)
}

export function purgeExpiredTrash(
  entries: VaultEntry[],
  nowMs: number = Date.now(),
): { entries: VaultEntry[]; purgedCount: number } {
  const retentionMs = TRASH_RETENTION_DAYS * MS_PER_DAY
  let purgedCount = 0
  const kept = entries.filter((entry) => {
    if (!isEntryInTrash(entry)) return true
    const deletedMs = Date.parse(entry.deletedAt!)
    if (Number.isNaN(deletedMs)) return true
    if (nowMs - deletedMs >= retentionMs) {
      purgedCount += 1
      return false
    }
    return true
  })
  return { entries: kept, purgedCount }
}

export interface BindingGroup {
  key: string
  type: BindingType
  value: string
  entries: VaultEntry[]
}

/**
 * 按结构化绑定媒介（绑定手机/辅助邮箱/微信/QQ 等）聚合活跃账号，用于“按绑定反查账号”图谱视图。
 */
export function aggregateBindings(activeEntries: VaultEntry[]): BindingGroup[] {
  const map = new Map<string, BindingGroup>()

  for (const entry of activeEntries) {
    const list = entry.bindings ?? []
    const seenInEntry = new Set<string>()
    for (const binding of list) {
      const normalizedValue = binding.value.trim()
      if (!normalizedValue) continue
      const key = `${binding.type}::${normalizedValue.toLowerCase()}`
      if (seenInEntry.has(key)) continue
      seenInEntry.add(key)

      const existing = map.get(key)
      if (existing) {
        existing.entries.push(entry)
      } else {
        map.set(key, {
          key,
          type: binding.type,
          value: normalizedValue,
          entries: [entry],
        })
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.entries.length !== a.entries.length) {
      return b.entries.length - a.entries.length
    }
    return a.value.localeCompare(b.value, 'zh-CN')
  })
}

export function collectReusableBindings(activeEntries: VaultEntry[]): AccountBinding[] {
  return aggregateBindings(activeEntries).map((g) => ({
    type: g.type,
    value: g.value,
  }))
}

/**
 * 根据用户输入的值自动推断绑定媒介类型（邮箱自动归「辅助邮箱」，11 位手机号自动归「绑定手机」），
 * 防止在表单里忘记切换类型导致把邮箱误标为手机号。
 */
export function inferBindingTypeFromValue(
  rawValue: string,
  fallback: BindingType,
): BindingType {
  const trimmed = rawValue.trim()
  if (!trimmed) return fallback
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'email'
  }
  if (/^(\+?86[-\s]?)?1[3-9]\d{9}$/.test(trimmed)) {
    return 'phone'
  }
  return fallback
}

export interface NextReminderSchedule {
  triggerAtEpochMs: number
  dueCount: number
  isOverdueNow: boolean
}

/**
 * 计算所有活跃账号下一次需要系统本地提醒的时间戳（上午 09:30，防夜间打扰，且不泄露任何账号敏感名）。
 */
export function computeNextReminderSchedule(
  activeEntries: VaultEntry[],
  now: Date = new Date(),
): NextReminderSchedule | null {
  const todayStr = getTodayDateString(now)
  let overdueCount = 0
  let earliestRemainingDays: number | null = null
  const remainingList: number[] = []

  for (const entry of activeEntries) {
    if (!entry.remindDays || entry.remindDays <= 0) continue
    const status = getReminderStatus(entry, todayStr)
    if (status.level === 'overdue') {
      overdueCount += 1
    } else if (status.daysRemaining !== null && status.daysRemaining > 0) {
      remainingList.push(status.daysRemaining)
      if (earliestRemainingDays === null || status.daysRemaining < earliestRemainingDays) {
        earliestRemainingDays = status.daysRemaining
      }
    }
  }

  if (overdueCount > 0) {
    // 已有超期账号：若当前早于今天 09:30 则今天 09:30 提醒，否则安排在明天上午 09:30
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 30, 0, 0)
    if (target.getTime() <= now.getTime() + 60_000) {
      target.setDate(target.getDate() + 1)
    }
    return {
      triggerAtEpochMs: target.getTime(),
      dueCount: overdueCount,
      isOverdueNow: true,
    }
  }

  if (earliestRemainingDays === null) {
    return null
  }

  const dueCountAtEarliest = remainingList.filter((d) => d <= earliestRemainingDays!).length
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 30, 0, 0)
  target.setDate(target.getDate() + earliestRemainingDays)

  return {
    triggerAtEpochMs: target.getTime(),
    dueCount: dueCountAtEarliest,
    isOverdueNow: false,
  }
}
