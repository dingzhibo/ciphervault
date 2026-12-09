import type { VaultEntry } from '../types/vault'

export type ReminderLevel = 'none' | 'ok' | 'soon' | 'overdue'

export interface ReminderStatus {
  level: ReminderLevel
  daysSinceLogin: number | null
  daysRemaining: number | null
  label: string
}

const MS_PER_DAY = 24 * 60 * 60 * 1000
const SOON_THRESHOLD_DAYS = 7

export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseUtcDate(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

export function getReminderStatus(
  entry: Pick<VaultEntry, 'lastLoginAt' | 'remindDays'>,
  todayStr: string = getTodayDateString(),
): ReminderStatus {
  if (!entry.remindDays || entry.remindDays <= 0) {
    return {
      level: 'none',
      daysSinceLogin: null,
      daysRemaining: null,
      label: '未开启防遗忘提醒',
    }
  }

  const lastMs = parseUtcDate(entry.lastLoginAt)
  const todayMs = parseUtcDate(todayStr)
  if (lastMs === null || todayMs === null) {
    return {
      level: 'overdue',
      daysSinceLogin: null,
      daysRemaining: 0,
      label: '未记录登录日期，建议打卡',
    }
  }

  const daysSinceLogin = Math.max(0, Math.floor((todayMs - lastMs) / MS_PER_DAY))
  const daysRemaining = entry.remindDays - daysSinceLogin

  if (daysRemaining <= 0) {
    const overdueDays = Math.abs(daysRemaining)
    return {
      level: 'overdue',
      daysSinceLogin,
      daysRemaining,
      label:
        overdueDays === 0
          ? `已满 ${entry.remindDays} 天未登录，建议今日登录`
          : `已超期 ${overdueDays} 天（${daysSinceLogin} 天未登录）`,
    }
  }

  if (daysRemaining <= SOON_THRESHOLD_DAYS) {
    return {
      level: 'soon',
      daysSinceLogin,
      daysRemaining,
      label: `${daysRemaining} 天后需要登录打卡`,
    }
  }

  return {
    level: 'ok',
    daysSinceLogin,
    daysRemaining,
    label: `正常 · ${daysRemaining} 天后提醒`,
  }
}

const LEVEL_PRIORITY: Record<ReminderLevel, number> = {
  overdue: 0,
  soon: 1,
  ok: 2,
  none: 3,
}

export function sortEntries(
  entries: VaultEntry[],
  todayStr: string = getTodayDateString(),
): VaultEntry[] {
  return [...entries].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1

    const statusA = getReminderStatus(a, todayStr)
    const statusB = getReminderStatus(b, todayStr)
    if (LEVEL_PRIORITY[statusA.level] !== LEVEL_PRIORITY[statusB.level]) {
      return LEVEL_PRIORITY[statusA.level] - LEVEL_PRIORITY[statusB.level]
    }

    if (
      statusA.daysRemaining !== null &&
      statusB.daysRemaining !== null &&
      statusA.daysRemaining !== statusB.daysRemaining
    ) {
      return statusA.daysRemaining - statusB.daysRemaining
    }

    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

export interface ReminderSummary {
  total: number
  overdueCount: number
  soonCount: number
  attentionCount: number
}

export function summarizeReminders(
  entries: VaultEntry[],
  todayStr: string = getTodayDateString(),
): ReminderSummary {
  let overdueCount = 0
  let soonCount = 0

  for (const entry of entries) {
    const status = getReminderStatus(entry, todayStr)
    if (status.level === 'overdue') overdueCount += 1
    else if (status.level === 'soon') soonCount += 1
  }

  return {
    total: entries.length,
    overdueCount,
    soonCount,
    attentionCount: overdueCount + soonCount,
  }
}
