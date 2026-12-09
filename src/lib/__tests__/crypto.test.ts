import { describe, expect, it } from 'vitest'
import {
  base64ToBytes,
  bytesToBase64,
  computeEnvelopeFingerprint,
  createVaultWithSession,
  decryptVault,
  decryptVaultWithDerivedSession,
  encryptVault,
  encryptVaultWithDerivedSession,
  unlockVaultAndGetSession,
  validateEnvelope,
} from '../crypto'
import type { VaultPayload } from '../../types/vault'

const TEST_ITERATIONS = 10_000

const samplePayload: VaultPayload = {
  schemaVersion: 1,
  settings: {
    autoLockMinutes: 5,
    lastExportedAt: '2026-12-08T08:00:00.000Z',
  },
  entries: [
    {
      id: 'entry-1',
      title: 'Google 主号',
      url: 'https://accounts.google.com',
      username: 'tester@gmail.com',
      password: 'P@ssw0rd!中文#2026',
      category: 'work',
      recoveryInfo: '绑定手机尾号 8821 / 辅助邮箱 test@qq.com',
      notes: '长期海外服务主账号',
      lastLoginAt: '2026-12-01',
      remindDays: 90,
      isPinned: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
}

describe('zero-knowledge crypto engine', () => {
  it('encrypts and decrypts vault payload with full fidelity', async () => {
    const envelope = await encryptVault(samplePayload, 'Master#Pass2026', TEST_ITERATIONS)
    expect(validateEnvelope(envelope)).toBe(true)
    // 确保密文中不包含任何明文密码或用户名片段
    const serialized = JSON.stringify(envelope)
    expect(serialized).not.toContain('tester@gmail.com')
    expect(serialized).not.toContain('P@ssw0rd')

    const decrypted = await decryptVault(envelope, 'Master#Pass2026')
    expect(decrypted).toEqual(samplePayload)
  })

  it('produces different salt, iv, and ciphertext for identical plaintext', async () => {
    const first = await encryptVault(samplePayload, 'SameMaster#99', TEST_ITERATIONS)
    const second = await encryptVault(samplePayload, 'SameMaster#99', TEST_ITERATIONS)

    expect(first.salt).not.toBe(second.salt)
    expect(first.iv).not.toBe(second.iv)
    expect(first.ciphertext).not.toBe(second.ciphertext)
  })

  it('rejects wrong master password', async () => {
    const envelope = await encryptVault(samplePayload, 'Correct#Pass1', TEST_ITERATIONS)
    await expect(decryptVault(envelope, 'Wrong#Pass2')).rejects.toThrow('主密码错误')
  })

  it('rejects tampered ciphertext via AES-GCM auth tag', async () => {
    const envelope = await encryptVault(samplePayload, 'Tamper#Test1', TEST_ITERATIONS)
    const bytes = base64ToBytes(envelope.ciphertext)
    bytes[0] ^= 0xff
    const tampered = {
      ...envelope,
      ciphertext: bytesToBase64(bytes),
    }

    await expect(decryptVault(tampered, 'Tamper#Test1')).rejects.toThrow('主密码错误')
  })

  it('supports re-encryption with a new master password', async () => {
    const oldEnvelope = await encryptVault(samplePayload, 'OldMaster#123', TEST_ITERATIONS)
    const unlocked = await decryptVault(oldEnvelope, 'OldMaster#123')
    const newEnvelope = await encryptVault(unlocked, 'NewMaster#456', TEST_ITERATIONS)

    await expect(decryptVault(newEnvelope, 'OldMaster#123')).rejects.toThrow()
    const decryptedWithNew = await decryptVault(newEnvelope, 'NewMaster#456')
    expect(decryptedWithNew).toEqual(samplePayload)
  })

  it('rejects empty password and malformed or DoS-iteration envelopes', async () => {
    await expect(encryptVault(samplePayload, '   ', TEST_ITERATIONS)).rejects.toThrow('主密码不能为空')

    const valid = await encryptVault(samplePayload, 'SafePass#123', TEST_ITERATIONS)
    expect(validateEnvelope({ ...valid, iterations: 100 })).toBe(false)
    expect(validateEnvelope({ ...valid, iterations: 99_999_999 })).toBe(false)
    expect(validateEnvelope({ ...valid, format: 'unknown' })).toBe(false)

    await expect(
      decryptVault({ ...valid, iterations: 100 }, 'SafePass#123'),
    ).rejects.toThrow('密文格式无效')
  })

  it('computes formatted short fingerprint', async () => {
    const envelope = await encryptVault(samplePayload, 'FingerPrint#88', TEST_ITERATIONS)
    const fp = await computeEnvelopeFingerprint(envelope)
    expect(fp).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
  })

  it('reuses salt with fresh random iv via derived session and interoperates with password unlock', async () => {
    const { envelope: env1, session } = await createVaultWithSession(
      samplePayload,
      'FastSession#2026',
      TEST_ITERATIONS,
    )

    // 复用同一 session 快速加密新数据：salt 不变，但 iv 与密文必须全新随机
    const updatedPayload: VaultPayload = {
      ...samplePayload,
      settings: { autoLockMinutes: 15 },
    }
    const env2 = await encryptVaultWithDerivedSession(updatedPayload, session)
    expect(env2.salt).toBe(env1.salt)
    expect(env2.iv).not.toBe(env1.iv)
    expect(env2.ciphertext).not.toBe(env1.ciphertext)

    // 1. 极速解密与普通主密码解密必须 100% 互通
    expect(await decryptVaultWithDerivedSession(env2, session)).toEqual(updatedPayload)
    const unlocked = await unlockVaultAndGetSession(env2, 'FastSession#2026')
    expect(unlocked.payload).toEqual(updatedPayload)
    expect(unlocked.session).toEqual(session)

    // 2. salt 不匹配时必须拒绝用旧 session 解密
    const otherEnv = await encryptVault(samplePayload, 'FastSession#2026', TEST_ITERATIONS)
    await expect(decryptVaultWithDerivedSession(otherEnv, session)).rejects.toThrow('盐值不匹配')
  })
})
