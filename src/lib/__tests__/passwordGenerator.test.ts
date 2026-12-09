import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GENERATOR_OPTIONS,
  evaluatePasswordStrength,
  generateSecurePassword,
} from '../passwordGenerator'

describe('secure password generator', () => {
  it('respects length and includes every selected character pool', () => {
    const pwd = generateSecurePassword({
      length: 20,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
      excludeAmbiguous: true,
    })

    expect(pwd).toHaveLength(20)
    expect(/[A-Z]/.test(pwd)).toBe(true)
    expect(/[a-z]/.test(pwd)).toBe(true)
    expect(/[0-9]/.test(pwd)).toBe(true)
    expect(/[^a-zA-Z0-9]/.test(pwd)).toBe(true)
    expect(/[0O1lI]/.test(pwd)).toBe(false)
  })

  it('throws when no character pool is enabled', () => {
    expect(() =>
      generateSecurePassword({
        ...DEFAULT_GENERATOR_OPTIONS,
        uppercase: false,
        lowercase: false,
        numbers: false,
        symbols: false,
      }),
    ).toThrow('请至少勾选一种字符类型')
  })

  it('evaluates weak vs strong passwords accurately', () => {
    expect(evaluatePasswordStrength('').score).toBe(0)
    expect(evaluatePasswordStrength('123456').score).toBe(1)
    expect(evaluatePasswordStrength('Abcdef12!@#987Xy').score).toBe(4)
  })
})
