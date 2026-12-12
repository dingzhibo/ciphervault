import { Capacitor, registerPlugin } from '@capacitor/core'
import type { VaultEntry } from '../types/vault'
import { computeNextReminderSchedule } from './vaultLifecycle'

export interface NativeReminderPluginInterface {
  getPermissionStatus(): Promise<{ granted: boolean }>
  requestPermission(): Promise<{ granted: boolean }>
  scheduleNextReminder(options: {
    triggerAtEpochMs: number
    dueCount: number
  }): Promise<{ scheduled: boolean }>
  cancelReminder(): Promise<void>
}

const NativeReminder = registerPlugin<NativeReminderPluginInterface>('NativeReminder')

export function isNativeReminderSupported(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable('NativeReminder')
    )
  } catch {
    return false
  }
}

export async function getNativeReminderPermission(): Promise<boolean> {
  if (!isNativeReminderSupported()) return false
  try {
    const res = await NativeReminder.getPermissionStatus()
    return Boolean(res.granted)
  } catch {
    return false
  }
}

export async function requestNativeReminderPermission(): Promise<boolean> {
  if (!isNativeReminderSupported()) return false
  try {
    const res = await NativeReminder.requestPermission()
    return Boolean(res.granted)
  } catch {
    return false
  }
}

/**
 * 在 Android 原生 App 中，根据当前活跃账号防回收周期自动更新下一次离线本地提醒（仅发脱敏计数，不泄露账号名）。
 */
export async function syncNativeLoginReminders(
  activeEntries: VaultEntry[],
  enabled: boolean,
): Promise<{ scheduledAt: number | null; dueCount: number }> {
  if (!isNativeReminderSupported()) {
    return { scheduledAt: null, dueCount: 0 }
  }

  try {
    if (!enabled) {
      await NativeReminder.cancelReminder()
      return { scheduledAt: null, dueCount: 0 }
    }

    const granted = await getNativeReminderPermission()
    if (!granted) {
      return { scheduledAt: null, dueCount: 0 }
    }

    const schedule = computeNextReminderSchedule(activeEntries)
    if (!schedule) {
      await NativeReminder.cancelReminder()
      return { scheduledAt: null, dueCount: 0 }
    }

    await NativeReminder.scheduleNextReminder({
      triggerAtEpochMs: schedule.triggerAtEpochMs,
      dueCount: schedule.dueCount,
    })
    return {
      scheduledAt: schedule.triggerAtEpochMs,
      dueCount: schedule.dueCount,
    }
  } catch {
    return { scheduledAt: null, dueCount: 0 }
  }
}
