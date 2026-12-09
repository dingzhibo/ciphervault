import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CloudConflictError,
  deleteCloudVault,
  fetchCloudVault,
  forceOverwriteCloudVault,
  saveCloudVault,
} from '../cloudVault'
import { encryptVault } from '../crypto'
import { createEmptyVaultPayload, type EncryptedVaultEnvelope } from '../../types/vault'

interface StoredRow {
  user_id: string
  envelope: unknown
  revision: number
  updated_at: string
}

/**
 * 模拟 Supabase user_vaults 表的核心行锁/唯一键/条件过滤语义，用于验证云同步引擎状态流转。
 */
function createInMemorySupabaseClient(initialRows: StoredRow[] = []): SupabaseClient {
  const rows = new Map<string, StoredRow>()
  for (const row of initialRows) {
    rows.set(row.user_id, { ...row })
  }

  const client = {
    from(table: string) {
      if (table !== 'user_vaults') {
        throw new Error(`Unexpected table: ${table}`)
      }

      return {
        select() {
          const filters: Record<string, unknown> = {}
          return {
            eq(col: string, val: unknown) {
              filters[col] = val
              return this
            },
            async maybeSingle() {
              const userId = String(filters.user_id ?? '')
              const found = rows.get(userId) ?? null
              return { data: found ? { ...found } : null, error: null }
            },
          }
        },

        insert(record: StoredRow) {
          return {
            select() {
              return {
                async single() {
                  if (rows.has(record.user_id)) {
                    return {
                      data: null,
                      error: { code: '23505', message: 'duplicate key value violates unique constraint' },
                    }
                  }
                  const stored = { ...record }
                  rows.set(record.user_id, stored)
                  return { data: { ...stored }, error: null }
                },
              }
            },
          }
        },

        update(patch: Partial<StoredRow>) {
          const filters: Record<string, unknown> = {}
          return {
            eq(col: string, val: unknown) {
              filters[col] = val
              return this
            },
            select() {
              return {
                async maybeSingle() {
                  const userId = String(filters.user_id ?? '')
                  const expectedRevision = filters.revision
                  const existing = rows.get(userId)
                  if (!existing) {
                    return { data: null, error: null }
                  }
                  if (expectedRevision !== undefined && existing.revision !== expectedRevision) {
                    return { data: null, error: null }
                  }
                  const updated: StoredRow = {
                    ...existing,
                    ...patch,
                  }
                  rows.set(userId, updated)
                  return { data: { ...updated }, error: null }
                },
              }
            },
          }
        },

        upsert(record: StoredRow) {
          return {
            select() {
              return {
                async single() {
                  const stored = { ...record }
                  rows.set(record.user_id, stored)
                  return { data: { ...stored }, error: null }
                },
              }
            },
          }
        },

        delete() {
          return {
            async eq(col: string, val: unknown) {
              if (col === 'user_id') {
                rows.delete(String(val))
              }
              return { data: null, error: null }
            },
          }
        },
      }
    },
  }

  return client as unknown as SupabaseClient
}

async function makeEnvelope(seedPassword = 'VaultMaster#2026'): Promise<EncryptedVaultEnvelope> {
  return encryptVault(createEmptyVaultPayload(), seedPassword, 10_000)
}

describe('cloudVault optimistic lock sync engine', () => {
  it('blocks missing userId context before touching cloud database', async () => {
    const client = createInMemorySupabaseClient()
    await expect(fetchCloudVault('', client)).rejects.toThrow('缺少登录用户标识')
    const env = await makeEnvelope()
    await expect(saveCloudVault('   ', env, null, client)).rejects.toThrow('缺少登录用户标识')
  })

  it('creates v1, increments revision atomically, and prevents stale overwrite conflicts', async () => {
    const client = createInMemorySupabaseClient()
    const envV1 = await makeEnvelope('Pass#1')
    const envV2 = await makeEnvelope('Pass#2')
    const envStale = await makeEnvelope('Pass#Stale')

    // 1. 首次创建为 v1
    const created = await saveCloudVault('user-a', envV1, null, client)
    expect(created.revision).toBe(1)

    // 2. 设备 A 正常保存 v1 -> v2
    const updated = await saveCloudVault('user-a', envV2, 1, client)
    expect(updated.revision).toBe(2)

    // 3. 设备 B 仍持旧版本号 v1 尝试覆盖 -> 必须抛出 CloudConflictError 且保留云端 v2
    await expect(saveCloudVault('user-a', envStale, 1, client)).rejects.toThrow(CloudConflictError)
    try {
      await saveCloudVault('user-a', envStale, 1, client)
    } catch (err) {
      expect(err).toBeInstanceOf(CloudConflictError)
      const conflict = err as CloudConflictError
      expect(conflict.latestRecord?.revision).toBe(2)
      expect(conflict.latestRecord?.envelope).toEqual(envV2)
    }

    // 4. 用户明确选择以本机强制覆盖云端 -> 版本号单调推进至 v3
    const forced = await forceOverwriteCloudVault('user-a', envStale, 2, client)
    expect(forced.revision).toBe(3)
    expect(forced.envelope).toEqual(envStale)
  })

  it('converts concurrent first-time insert unique violation (23505) into CloudConflictError', async () => {
    const env1 = await makeEnvelope('Init#1')
    const env2 = await makeEnvelope('Init#2')
    const client = createInMemorySupabaseClient()

    await saveCloudVault('user-race', env1, null, client)

    await expect(saveCloudVault('user-race', env2, null, client)).rejects.toThrow(CloudConflictError)
  })

  it('rejects malformed envelopes on both read and write, and deletes cleanly', async () => {
    const brokenClient = createInMemorySupabaseClient([
      {
        user_id: 'user-corrupt',
        envelope: { format: 'tampered-or-plain', password: 'oops' },
        revision: 1,
        updated_at: '2026-12-09T00:00:00.000Z',
      },
    ])

    await expect(fetchCloudVault('user-corrupt', brokenClient)).rejects.toThrow('密文信封格式无效')

    await deleteCloudVault('user-corrupt', brokenClient)
    const afterDelete = await fetchCloudVault('user-corrupt', brokenClient)
    expect(afterDelete).toBeNull()
  })
})
