export interface PasswordGeneratorOptions {
  length: number
  uppercase: boolean
  lowercase: boolean
  numbers: boolean
  symbols: boolean
  excludeAmbiguous: boolean
}

export const DEFAULT_GENERATOR_OPTIONS: PasswordGeneratorOptions = {
  length: 16,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: true,
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const NUMBERS = '0123456789'
const SYMBOLS = '!@#$%^&*()-_=+[]{}<>?'
const AMBIGUOUS_PATTERN = /[0O1lI]/g

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0
  const maxUint32 = 0xffffffff
  const limit = maxUint32 - (maxUint32 % maxExclusive)
  const buf = new Uint32Array(1)
  let value = 0
  do {
    globalThis.crypto.getRandomValues(buf)
    value = buf[0]
  } while (value >= limit)
  return value % maxExclusive
}

function pickRandomChar(charset: string): string {
  return charset[randomInt(charset.length)]
}

export function generateSecurePassword(options: PasswordGeneratorOptions): string {
  const length = Math.max(6, Math.min(64, Math.floor(options.length)))

  const filterAmbiguous = (chars: string) =>
    options.excludeAmbiguous ? chars.replace(AMBIGUOUS_PATTERN, '') : chars

  const pools: string[] = []
  if (options.uppercase) pools.push(filterAmbiguous(UPPER))
  if (options.lowercase) pools.push(filterAmbiguous(LOWER))
  if (options.numbers) pools.push(filterAmbiguous(NUMBERS))
  if (options.symbols) pools.push(SYMBOLS)

  if (pools.length === 0) {
    throw new Error('请至少勾选一种字符类型')
  }

  const allChars = pools.join('')
  const result: string[] = []

  // 确保每个已勾选的字符类型至少包含一个字符
  for (const pool of pools) {
    if (result.length < length) {
      result.push(pickRandomChar(pool))
    }
  }

  while (result.length < length) {
    result.push(pickRandomChar(allChars))
  }

  // Fisher-Yates 密码学随机洗牌
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    const tmp = result[i]
    result[i] = result[j]
    result[j] = tmp
  }

  return result.join('')
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4
  label: string
  barClass: string
  textClass: string
  entropyBits: number
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return {
      score: 0,
      label: '未输入',
      barClass: 'bg-zinc-700',
      textClass: 'text-zinc-500',
      entropyBits: 0,
    }
  }

  let poolSize = 0
  if (/[a-z]/.test(password)) poolSize += 26
  if (/[A-Z]/.test(password)) poolSize += 26
  if (/[0-9]/.test(password)) poolSize += 10
  if (/[^a-zA-Z0-9]/.test(password)) poolSize += 32

  const entropyBits = Math.round(password.length * Math.log2(Math.max(poolSize, 1)))

  if (password.length < 8 || entropyBits < 35) {
    return {
      score: 1,
      label: '较弱',
      barClass: 'bg-rose-500',
      textClass: 'text-rose-400',
      entropyBits,
    }
  }
  if (entropyBits < 55) {
    return {
      score: 2,
      label: '一般',
      barClass: 'bg-amber-500',
      textClass: 'text-amber-400',
      entropyBits,
    }
  }
  if (entropyBits < 80) {
    return {
      score: 3,
      label: '较强',
      barClass: 'bg-sky-500',
      textClass: 'text-sky-400',
      entropyBits,
    }
  }
  return {
    score: 4,
    label: '极强',
    barClass: 'bg-emerald-500',
    textClass: 'text-emerald-400',
    entropyBits,
  }
}
