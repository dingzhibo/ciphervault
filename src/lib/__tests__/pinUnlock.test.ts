import { describe, expect, it } from 'vitest'
import {
  createPinBindingRecord,
  getPinScope,
  isValidSixDigitPin,
  MAX_PIN_ATTEMPTS,
  verifyPinBindingRecord,
} from '../pinUnlock'
import { base64ToBytes, bytesToBase64 } from '../crypto'

const TEST_ITERATIONS = 10_000

describe('6-digit PIN local encryption and lockout engine', () => {
  it('validates 6-digit numeric format strictly', () => {
    expect(isValidSixDigitPin('024680')).toBe(true)
    expect(isValidSixDigitPin('12345')).toBe(false)
    expect(isValidSixDigitPin('1234567')).toBe(false)
    expect(isValidSixDigitPin('12345a')).toBe(false)
    expect(isValidSixDigitPin('')).toBe(false)
  })

  it('encrypts and decrypts master password plus cachedSession without plaintext leakage', async () => {
    const record = await createPinBindingRecord(
      {
        masterPassword: 'LongMaster#Pass2026!',
        cachedSession: {
          salt: 'c2FsdDEyMzQ1Njc4OTAxMg==',
          iterations: 600_000,
          rawKeyBase64: 'cmF3a2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY=',
        },
      },
      '258369',
      TEST_ITERATIONS,
    )

    expect(JSON.stringify(record)).not.toContain('LongMaster')
    expect(record.fastUnlockReady).toBe(true)

    const result = await verifyPinBindingRecord(record, '258369')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.secret.masterPassword).toBe('LongMaster#Pass2026!')
      expect(result.secret.cachedSession?.salt).toBe('c2FsdDEyMzQ1Njc4OTAxMg==')
      expect(result.resetRecord.failedAttempts).toBe(0)
    }
  })

  it('resets failed attempts after valid unlock and wipes binding on the 5th consecutive failure', async () => {
    let current = await createPinBindingRecord(
      { masterPassword: 'ProtectMe#999' },
      '112233',
      TEST_ITERATIONS,
    )

    // 先错 2 次，剩余 3 次
    const fail1 = await verifyPinBindingRecord(current, '000000')
    expect(fail1.ok).toBe(false)
    if (!fail1.ok) {
      expect(fail1.wiped).toBe(false)
      expect(fail1.remainingAttempts).toBe(MAX_PIN_ATTEMPTS - 1)
      current = fail1.nextRecord!
    }

    const fail2 = await verifyPinBindingRecord(current, '999999')
    expect(fail2.ok).toBe(false)
    if (!fail2.ok) {
      expect(fail2.wiped).toBe(false)
      expect(fail2.remainingAttempts).toBe(MAX_PIN_ATTEMPTS - 2)
      current = fail2.nextRecord!
    }

    // 第 3 次输入正确 -> 失败次数必须清零
    const recovered = await verifyPinBindingRecord(current, '112233')
    expect(recovered.ok).toBe(true)
    if (recovered.ok) {
      expect(recovered.resetRecord.failedAttempts).toBe(0)
      current = recovered.resetRecord
    }

    // 之后连续输错 5 次 -> 第 5 次必须触发 wiped 熔断销毁
    for (let attempt = 1; attempt <= MAX_PIN_ATTEMPTS; attempt += 1) {
      const res = await verifyPinBindingRecord(current, '654321')
      expect(res.ok).toBe(false)
      if (!res.ok) {
        if (attempt < MAX_PIN_ATTEMPTS) {
          expect(res.wiped).toBe(false)
          expect(res.remainingAttempts).toBe(MAX_PIN_ATTEMPTS - attempt)
          current = res.nextRecord!
        } else {
          expect(res.wiped).toBe(true)
          expect(res.remainingAttempts).toBe(0)
          expect(res.nextRecord).toBeNull()
        }
      }
    }
  })

  it('detects ciphertext tampering and isolates account scopes', async () => {
    const record = await createPinBindingRecord(
      { masterPassword: 'TamperCheck#1' },
      '888666',
      TEST_ITERATIONS,
    )
    const bytes = base64ToBytes(record.ciphertext)
    bytes[0] ^= 0xff
    const tampered = { ...record, ciphertext: bytesToBase64(bytes) }

    const res = await verifyPinBindingRecord(tampered, '888666')
    expect(res.ok).toBe(false)

    expect(getPinScope(null)).toBe('local')
    expect(getPinScope('u1')).toBe('user:u1')
    expect(getPinScope('u1')).not.toBe(getPinScope('u2'))
  })
})
