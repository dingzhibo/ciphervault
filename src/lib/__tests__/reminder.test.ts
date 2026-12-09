import { describe, expect, it } from 'vitest'
import { getReminderStatus, sortEntries, summarizeReminders } from '../reminder'
import type { VaultEntry } from '../../types/vault'

function makeEntry(overrides: Partial<VaultEntry>): VaultEntry {
  return {
    id: 'id-1',
    title: 'Test',
    url: '',
    username: 'user',
    password: 'secret',
    category: 'social',
    recoveryInfo: '',
    notes: '',
    lastLoginAt: '2026-12-01',
    remindDays: 60,
    isPinned: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('login anti-forget reminder logic', () => {
  const today = '2026-12-08'

  it('returns none when reminder is disabled', () => {
    const status = getReminderStatus({ lastLoginAt: '2020-01-01', remindDays: 0 }, today)
    expect(status.level).toBe('none')
    expect(status.daysRemaining).toBeNull()
  })

  it('returns ok when comfortably within reminder cycle', () => {
    const status = getReminderStatus({ lastLoginAt: '2026-11-28', remindDays: 60 }, today)
    expect(status.level).toBe('ok')
    expect(status.daysSinceLogin).toBe(10)
    expect(status.daysRemaining).toBe(50)
  })

  it('returns soon when within 7 days of deadline', () => {
    const status = getReminderStatus({ lastLoginAt: '2026-10-15', remindDays: 60 }, today)
    expect(status.level).toBe('soon')
    expect(status.daysRemaining).toBe(6)
  })

  it('returns overdue when reaching or exceeding remindDays', () => {
    const exact = getReminderStatus({ lastLoginAt: '2026-10-09', remindDays: 60 }, today)
    expect(exact.level).toBe('overdue')
    expect(exact.daysRemaining).toBe(0)

    const late = getReminderStatus({ lastLoginAt: '2026-09-20', remindDays: 60 }, today)
    expect(late.level).toBe('overdue')
    expect(late.daysRemaining).toBe(-19)
  })

  it('marks missing or invalid lastLoginAt as overdue when remindDays > 0', () => {
    const missing = getReminderStatus({ lastLoginAt: '', remindDays: 30 }, today)
    expect(missing.level).toBe('overdue')
  })

  it('sorts pinned first, then overdue, soon, ok, none', () => {
    const ok = makeEntry({ id: 'ok', lastLoginAt: '2026-12-05', remindDays: 60 })
    const overdue = makeEntry({ id: 'overdue', lastLoginAt: '2026-09-01', remindDays: 60 })
    const soon = makeEntry({ id: 'soon', lastLoginAt: '2026-10-12', remindDays: 60 })
    const pinned = makeEntry({ id: 'pinned', lastLoginAt: '2026-12-08', remindDays: 0, isPinned: true })

    const sorted = sortEntries([ok, soon, overdue, pinned], today)
    expect(sorted.map((e) => e.id)).toEqual(['pinned', 'overdue', 'soon', 'ok'])

    const summary = summarizeReminders([ok, soon, overdue, pinned], today)
    expect(summary).toEqual({
      total: 4,
      overdueCount: 1,
      soonCount: 1,
      attentionCount: 2,
    })
  })
})
