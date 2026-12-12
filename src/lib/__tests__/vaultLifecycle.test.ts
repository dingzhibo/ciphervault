import { describe, expect, it } from 'vitest'
import {
  aggregateBindings,
  appendPasswordHistory,
  computeNextReminderSchedule,
  getTrashRemainingDays,
  inferBindingTypeFromValue,
  MAX_PASSWORD_HISTORY,
  purgeExpiredTrash,
  splitActiveAndTrash,
} from '../vaultLifecycle'
import type { VaultEntry } from '../../types/vault'

function makeEntry(overrides: Partial<VaultEntry>): VaultEntry {
  return {
    id: 'e-1',
    title: 'Sample',
    url: '',
    username: 'u1',
    password: 'p1',
    category: 'other',
    recoveryInfo: '',
    notes: '',
    lastLoginAt: '2026-12-01',
    remindDays: 0,
    isPinned: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('vault lifecycle: password history, 30-day trash, bindings graph, and reminders', () => {
  it('archives changed passwords up to 5 entries and ignores unchanged saves', () => {
    let history = appendPasswordHistory(undefined, 'p0', 'p0', '2026-12-01T00:00:00Z')
    expect(history).toBeUndefined()

    for (let i = 1; i <= 7; i += 1) {
      history = appendPasswordHistory(history, `old-${i}`, `new-${i}`, `2026-12-0${i}T00:00:00Z`)
    }
    expect(history).toHaveLength(MAX_PASSWORD_HISTORY)
    expect(history?.[0].password).toBe('old-7')
    expect(history?.[4].password).toBe('old-3')
  })

  it('splits active vs trash entries and purges entries older than 30 days', () => {
    const nowMs = Date.parse('2026-12-12T00:00:00.000Z')
    const active = makeEntry({ id: 'active' })
    const recentTrash = makeEntry({ id: 'recent', deletedAt: '2026-12-02T00:00:00.000Z' })
    const expiredTrash = makeEntry({ id: 'expired', deletedAt: '2026-11-01T00:00:00.000Z' })

    expect(getTrashRemainingDays(recentTrash.deletedAt!, nowMs)).toBe(20)

    const { entries, purgedCount } = purgeExpiredTrash([active, recentTrash, expiredTrash], nowMs)
    expect(purgedCount).toBe(1)
    expect(entries.map((e) => e.id)).toEqual(['active', 'recent'])

    const split = splitActiveAndTrash(entries)
    expect(split.activeEntries.map((e) => e.id)).toEqual(['active'])
    expect(split.trashEntries.map((e) => e.id)).toEqual(['recent'])
  })

  it('aggregates structured bindings case-insensitively and sorts by linked account count', () => {
    const e1 = makeEntry({
      id: '1',
      title: 'QQ',
      bindings: [
        { type: 'phone', value: '尾号 8821' },
        { type: 'email', value: 'Backup@QQ.com' },
      ],
    })
    const e2 = makeEntry({
      id: '2',
      title: 'Google',
      bindings: [
        { type: 'phone', value: '尾号 8821' },
        { type: 'email', value: 'backup@qq.com' },
      ],
    })
    const e3 = makeEntry({
      id: '3',
      title: 'GitHub',
      bindings: [{ type: 'phone', value: '尾号 8821' }],
    })

    const groups = aggregateBindings([e1, e2, e3])
    expect(groups).toHaveLength(2)
    expect(groups[0].value).toBe('尾号 8821')
    expect(groups[0].entries.map((e) => e.id)).toEqual(['1', '2', '3'])
    expect(groups[1].entries).toHaveLength(2)
  })

  it('computes earliest offline reminder schedule for upcoming and overdue accounts', () => {
    const now = new Date(2026, 11, 12, 8, 0, 0) // 2026-12-12 08:00
    const upcoming = makeEntry({ id: 'up', lastLoginAt: '2026-12-01', remindDays: 30 })
    const schedule = computeNextReminderSchedule([upcoming], now)
    expect(schedule).not.toBeNull()
    expect(schedule?.isOverdueNow).toBe(false)
    expect(schedule?.dueCount).toBe(1)

    const overdue = makeEntry({ id: 'ov', lastLoginAt: '2026-09-01', remindDays: 60 })
    const overdueSchedule = computeNextReminderSchedule([upcoming, overdue], now)
    expect(overdueSchedule?.isOverdueNow).toBe(true)
    expect(overdueSchedule?.dueCount).toBe(1)
  })

  it('infers email and mobile phone binding types automatically while preserving fallback for custom text', () => {
    expect(inferBindingTypeFromValue('demo@qq.com', 'phone')).toBe('email')
    expect(inferBindingTypeFromValue('user.name+1@gmail.com', 'other')).toBe('email')
    expect(inferBindingTypeFromValue('13800138000', 'email')).toBe('phone')
    expect(inferBindingTypeFromValue('+86 13912345678', 'other')).toBe('phone')
    expect(inferBindingTypeFromValue('微信主号', 'wechat')).toBe('wechat')
    expect(inferBindingTypeFromValue('尾号 8821', 'phone')).toBe('phone')
  })
})
