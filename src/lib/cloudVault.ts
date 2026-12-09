import type { SupabaseClient } from '@supabase/supabase-js'
import type { EncryptedVaultEnvelope } from '../types/vault'
import { validateEnvelope } from './crypto'
import { supabase } from './supabase'

export const CLOUD_VAULT_TABLE = 'user_vaults'

export interface CloudVaultRecord {
  userId: string
  envelope: EncryptedVaultEnvelope
  revision: number
  updatedAt: string
}

export type CloudSyncStatus = 'local' | 'synced' | 'syncing' | 'conflict' | 'error'

interface RawVaultRow {
  user_id: string
  envelope: unknown
  revision: number | string
  updated_at: string
}

export class CloudConflictError extends Error {
  readonly latestRecord: CloudVaultRecord | null

  constructor(message: string, latestRecord: CloudVaultRecord | null) {
    super(message)
    this.name = 'CloudConflictError'
    this.latestRecord = latestRecord
  }
}

function getClient(override?: SupabaseClient | null): SupabaseClient {
  const client = override ?? supabase
  if (!client) {
    throw new Error('尚未配置 Supabase 云同步环境变量（VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY）')
  }
  return client
}

function assertUserId(userId: string): void {
  if (!userId || !userId.trim()) {
    throw new Error('缺少登录用户标识，已拦截越权云端操作')
  }
}

function toCloudVaultRecord(row: RawVaultRow): CloudVaultRecord {
  if (!validateEnvelope(row.envelope)) {
    throw new Error('云端存储的密文信封格式无效或已损坏，请检查数据完整性')
  }
  const revision = Number(row.revision)
  if (!Number.isInteger(revision) || revision < 1) {
    throw new Error('云端版本号格式异常')
  }
  return {
    userId: row.user_id,
    envelope: row.envelope,
    revision,
    updatedAt: row.updated_at,
  }
}

function formatSupabaseError(error: { code?: string; message?: string }): string {
  if (error.code === '42P01') {
    return '云端数据表 public.user_vaults 尚未创建，请先在 Supabase SQL Editor 执行 supabase/schema.sql'
  }
  if (error.code === '42501') {
    return '云端权限被拒绝（RLS 拦截），请确认已登录且执行了完整的 schema.sql 权限策略'
  }
  return error.message || '云端数据库请求失败'
}

export async function fetchCloudVault(
  userId: string,
  clientOverride?: SupabaseClient | null,
): Promise<CloudVaultRecord | null> {
  assertUserId(userId)
  const client = getClient(clientOverride)

  const { data, error } = await client
    .from(CLOUD_VAULT_TABLE)
    .select('user_id, envelope, revision, updated_at')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    throw new Error(formatSupabaseError(error))
  }
  if (!data) {
    return null
  }
  return toCloudVaultRecord(data as RawVaultRow)
}

export async function createCloudVault(
  userId: string,
  envelope: EncryptedVaultEnvelope,
  clientOverride?: SupabaseClient | null,
): Promise<CloudVaultRecord> {
  assertUserId(userId)
  if (!validateEnvelope(envelope)) {
    throw new Error('待上传的密文信封格式不合法')
  }
  const client = getClient(clientOverride)
  const nowIso = new Date().toISOString()

  const { data, error } = await client
    .from(CLOUD_VAULT_TABLE)
    .insert({
      user_id: userId,
      envelope,
      revision: 1,
      updated_at: nowIso,
    })
    .select('user_id, envelope, revision, updated_at')
    .single()

  if (error) {
    // 23505 = 唯一键冲突，说明另一台设备已抢先创建了保险箱
    if (error.code === '23505') {
      const latest = await fetchCloudVault(userId, client).catch(() => null)
      throw new CloudConflictError('另一台设备已初始化云端保险箱，请先拉取最新版本', latest)
    }
    throw new Error(formatSupabaseError(error))
  }

  return toCloudVaultRecord(data as RawVaultRow)
}

export async function saveCloudVault(
  userId: string,
  envelope: EncryptedVaultEnvelope,
  expectedRevision: number | null,
  clientOverride?: SupabaseClient | null,
): Promise<CloudVaultRecord> {
  assertUserId(userId)
  if (!validateEnvelope(envelope)) {
    throw new Error('待同步的密文信封格式不合法')
  }
  if (expectedRevision === null) {
    return createCloudVault(userId, envelope, clientOverride)
  }
  if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
    throw new Error('无效的同步版本号')
  }

  const client = getClient(clientOverride)
  const nowIso = new Date().toISOString()

  const { data, error } = await client
    .from(CLOUD_VAULT_TABLE)
    .update({
      envelope,
      revision: expectedRevision + 1,
      updated_at: nowIso,
    })
    .eq('user_id', userId)
    .eq('revision', expectedRevision)
    .select('user_id, envelope, revision, updated_at')
    .maybeSingle()

  if (error) {
    throw new Error(formatSupabaseError(error))
  }

  if (!data) {
    const latest = await fetchCloudVault(userId, client).catch(() => null)
    throw new CloudConflictError(
      latest
        ? `检测到其他设备已更新云端数据（当前版本 v${expectedRevision}，云端最新 v${latest.revision}），已阻止静默覆盖`
        : '云端记录版本已变更或被清空，已阻止静默覆盖',
      latest,
    )
  }

  return toCloudVaultRecord(data as RawVaultRow)
}

export async function forceOverwriteCloudVault(
  userId: string,
  envelope: EncryptedVaultEnvelope,
  latestRemoteRevision: number | null,
  clientOverride?: SupabaseClient | null,
): Promise<CloudVaultRecord> {
  assertUserId(userId)
  if (!validateEnvelope(envelope)) {
    throw new Error('待写入的密文信封格式不合法')
  }

  const client = getClient(clientOverride)
  const nowIso = new Date().toISOString()
  const nextRevision = Math.max(1, (latestRemoteRevision ?? 0) + 1)

  const { data, error } = await client
    .from(CLOUD_VAULT_TABLE)
    .upsert(
      {
        user_id: userId,
        envelope,
        revision: nextRevision,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' },
    )
    .select('user_id, envelope, revision, updated_at')
    .single()

  if (error) {
    throw new Error(formatSupabaseError(error))
  }
  return toCloudVaultRecord(data as RawVaultRow)
}

export async function deleteCloudVault(
  userId: string,
  clientOverride?: SupabaseClient | null,
): Promise<void> {
  assertUserId(userId)
  const client = getClient(clientOverride)

  const { error } = await client.from(CLOUD_VAULT_TABLE).delete().eq('user_id', userId)
  if (error) {
    throw new Error(formatSupabaseError(error))
  }
}
