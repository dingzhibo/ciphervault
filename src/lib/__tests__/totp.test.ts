import { describe, expect, it } from 'vitest'
import { generateTotpCode, isValidTotpInput, parseTotpInput } from '../totp'

// RFC 6238 Appendix B 标准测试种子："12345678901234567890" 的 Base32 编码
const RFC6238_SHA1_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('RFC 6238 TOTP 2FA generator', () => {
  it('matches official RFC 6238 SHA-1 test vectors (6-digit and 8-digit)', async () => {
    const uri8 = `otpauth://totp/Test:user?secret=${RFC6238_SHA1_SECRET}&digits=8&period=30&algorithm=SHA1`

    const t59 = await generateTotpCode(uri8, 59 * 1000)
    expect(t59.code).toBe('94287082')
    expect(t59.formattedCode).toBe('9428 7082')
    expect(t59.remainingSeconds).toBe(1)

    const t1111 = await generateTotpCode(uri8, 1111111109 * 1000)
    expect(t1111.code).toBe('07081804')

    const t1234 = await generateTotpCode(RFC6238_SHA1_SECRET, 1234567890 * 1000)
    expect(t1234.code).toBe('005924')
    expect(t1234.formattedCode).toBe('005 924')
  })

  it('parses spaces/hyphens in raw Base32 and otpauth URI parameters', () => {
    const parsedRaw = parseTotpInput('jbsw y3dp-ehpk 3pxp')
    expect(parsedRaw).toEqual({
      secret: 'JBSWY3DPEHPK3PXP',
      algorithm: 'SHA-1',
      digits: 6,
      period: 30,
    })

    const parsedUri = parseTotpInput(
      'otpauth://totp/GitHub:dingzhibo%40gmail.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&algorithm=SHA256&digits=6&period=30',
    )
    expect(parsedUri.issuer).toBe('GitHub')
    expect(parsedUri.accountName).toBe('dingzhibo@gmail.com')
    expect(parsedUri.algorithm).toBe('SHA-256')
    expect(parsedUri.secret).toBe('JBSWY3DPEHPK3PXP')

    const parsedFallbackIssuer = parseTotpInput(
      'otpauth://totp/Google:test%40gmail.com?secret=JBSWY3DPEHPK3PXP',
    )
    expect(parsedFallbackIssuer.issuer).toBe('Google')
    expect(parsedFallbackIssuer.accountName).toBe('test@gmail.com')
  })

  it('rejects malformed secrets and unsupported otpauth types', () => {
    expect(isValidTotpInput('')).toBe(false)
    expect(isValidTotpInput('INVALID-0189')).toBe(false)
    expect(isValidTotpInput('otpauth://hotp/Test?secret=JBSWY3DPEHPK3PXP')).toBe(false)
    expect(isValidTotpInput('otpauth://totp/NoSecret?issuer=Test')).toBe(false)
  })
})
