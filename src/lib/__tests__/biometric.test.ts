import { describe, expect, it } from 'vitest'
import {
  deserializeBiometricSecret,
  getBiometricScope,
  isNativeAndroidBiometricRuntime,
  isValidBiometricBinding,
  serializeBiometricSecret,
  unwrapBiometricSecretWithPrfKey,
  unwrapMasterPasswordWithPrfKey,
  wrapBiometricSecretWithPrfKey,
  wrapMasterPasswordWithPrfKey,
} from '../biometric'
import { base64ToBytes, bytesToBase64 } from '../crypto'

function makePrfKey(fillByte: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(32))
  bytes.fill(fillByte)
  return bytes
}

describe('WebAuthn PRF biometric master password wrapping', () => {
  it('wraps and unwraps master password with matching hardware PRF key', async () => {
    const prfKey = makePrfKey(0xab)
    const master = 'My$ecretMaster#2026中文'

    const wrapped = await wrapMasterPasswordWithPrfKey(master, prfKey)
    expect(JSON.stringify(wrapped)).not.toContain('My$ecretMaster')

    const recovered = await unwrapMasterPasswordWithPrfKey(wrapped, prfKey)
    expect(recovered).toBe(master)
  })

  it('produces fresh random salt and iv on every wrap', async () => {
    const prfKey = makePrfKey(0x22)
    const first = await wrapMasterPasswordWithPrfKey('SameMaster#1', prfKey)
    const second = await wrapMasterPasswordWithPrfKey('SameMaster#1', prfKey)

    expect(first.hkdfSalt).not.toBe(second.hkdfSalt)
    expect(first.iv).not.toBe(second.iv)
    expect(first.wrappedMasterPassword).not.toBe(second.wrappedMasterPassword)
  })

  it('rejects wrong hardware PRF key and tampered wrapped ciphertext', async () => {
    const correctKey = makePrfKey(0x11)
    const wrongKey = makePrfKey(0x99)
    const wrapped = await wrapMasterPasswordWithPrfKey('Master#Protect99', correctKey)

    await expect(unwrapMasterPasswordWithPrfKey(wrapped, wrongKey)).rejects.toThrow('硬件密钥校验失败')

    const cipherBytes = base64ToBytes(wrapped.wrappedMasterPassword)
    cipherBytes[0] ^= 0xff
    const tampered = {
      ...wrapped,
      wrappedMasterPassword: bytesToBase64(cipherBytes),
    }

    await expect(unwrapMasterPasswordWithPrfKey(tampered, correctKey)).rejects.toThrow(
      '硬件密钥校验失败',
    )
  })

  it('rejects short PRF key, empty master password, and isolates account scopes', async () => {
    const shortKey = new Uint8Array(new ArrayBuffer(8))
    await expect(wrapMasterPasswordWithPrfKey('ValidMaster#1', shortKey)).rejects.toThrow(
      '硬件派生密钥长度不足',
    )
    await expect(wrapMasterPasswordWithPrfKey('', makePrfKey(0x55))).rejects.toThrow(
      '主密码不能为空',
    )

    expect(getBiometricScope(null)).toBe('local')
    expect(getBiometricScope('   ')).toBe('local')
    expect(getBiometricScope('uid-123')).toBe('user:uid-123')
    expect(getBiometricScope('uid-123')).not.toBe(getBiometricScope('uid-456'))

    expect(
      isValidBiometricBinding({
        version: 1,
        credentialId: 'abc',
        prfSalt: 'def',
        hkdfSalt: 'ghi',
        iv: 'jkl',
        wrappedMasterPassword: 'mno',
        rpId: 'dingzhibo.github.io',
        createdAt: '2026-12-09T00:00:00.000Z',
      }),
    ).toBe(true)
    expect(isValidBiometricBinding({ version: 2 })).toBe(false)
  })

  it('wraps v2 secret with cachedSession and stays backward-compatible with legacy string bindings', async () => {
    const prfKey = makePrfKey(0x7c)
    const v2Wrapped = await wrapBiometricSecretWithPrfKey(
      {
        masterPassword: 'Master#Fast2026',
        cachedSession: {
          salt: 'c2FsdDEyMzQ1Njc4OTAxMg==',
          iterations: 600_000,
          rawKeyBase64: 'cmF3a2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY=',
        },
      },
      prfKey,
    )

    const v2Unwrapped = await unwrapBiometricSecretWithPrfKey(v2Wrapped, prfKey)
    expect(v2Unwrapped.masterPassword).toBe('Master#Fast2026')
    expect(v2Unwrapped.cachedSession?.salt).toBe('c2FsdDEyMzQ1Njc4OTAxMg==')

    // 旧版仅封装纯主密码字符串的绑定必须依然无缝可读
    const legacyWrapped = await wrapMasterPasswordWithPrfKey('Legacy#Pass1', prfKey)
    const legacyUnwrapped = await unwrapBiometricSecretWithPrfKey(legacyWrapped, prfKey)
    expect(legacyUnwrapped.masterPassword).toBe('Legacy#Pass1')
    expect(legacyUnwrapped.cachedSession).toBeUndefined()
  })

  it('serializes and deserializes native keystore payloads and detects non-native runtime in node', () => {
    expect(isNativeAndroidBiometricRuntime()).toBe(false)

    const raw = serializeBiometricSecret({
      masterPassword: 'Native#Android2026',
      cachedSession: {
        salt: 'c2FsdDEyMzQ1Njc4OTAxMg==',
        iterations: 600_000,
        rawKeyBase64: 'cmF3a2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY=',
      },
    })
    const parsed = deserializeBiometricSecret(raw)
    expect(parsed.masterPassword).toBe('Native#Android2026')
    expect(parsed.cachedSession?.iterations).toBe(600_000)

    expect(deserializeBiometricSecret('PlainLegacySecret').masterPassword).toBe('PlainLegacySecret')
    expect(() => serializeBiometricSecret({ masterPassword: '' })).toThrow('主密码不能为空')
  })
})
