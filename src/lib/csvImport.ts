import type { CategoryId, VaultEntry } from '../types/vault'
import { isValidTotpInput } from './totp'
import { getTodayDateString } from './reminder'

export type DetectedCsvSource = 'chrome' | 'bitwarden' | 'generic'

export interface CsvImportCandidate {
  tempId: string
  title: string
  url: string
  username: string
  password: string
  category: CategoryId
  notes: string
  totpSecret?: string
  isPinned: boolean
  isDuplicate: boolean
  duplicateReason?: string
}

export interface CsvImportPreview {
  source: DetectedCsvSource
  totalRows: number
  candidates: CsvImportCandidate[]
  newCount: number
  duplicateCount: number
  skippedCount: number
}

/**
 * 零依赖 RFC 4180 标准 CSV 解析器：正确处理引号包裹逗号、转义双引号 ("") 及单元格内换行。
 */
export function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    const next = text[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(currentField)
      currentField = ''
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField)
      rows.push(currentRow)
      currentRow = []
      currentField = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField)
      rows.push(currentRow)
      currentRow = []
      currentField = ''
    } else {
      currentField += ch
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField)
    rows.push(currentRow)
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0))
}

function extractHost(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    return new URL(withProtocol).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return trimmed.toLowerCase()
  }
}

export function inferCategoryFromEntry(title: string, url: string): CategoryId {
  const hay = `${title} ${url}`.toLowerCase()
  if (
    /(github|gitlab|vercel|supabase|cloudflare|aliyun|tencent|aws|docker|npmjs|openai|anthropic|gemini|cursor|ssh|vps|server)/.test(
      hay,
    )
  ) {
    return 'dev'
  }
  if (
    /(qq\.com|weixin|wechat|weibo|douyin|tiktok|xiaohongshu|twitter|x\.com|telegram|discord|zhihu|reddit|instagram)/.test(
      hay,
    )
  ) {
    return 'social'
  }
  if (
    /(google|gmail|outlook|live\.com|office|feishu|dingtalk|slack|notion|163\.com|126\.com|icloud|apple)/.test(
      hay,
    )
  ) {
    return 'work'
  }
  if (
    /(alipay|bank|icbc|cmb|ccb|boc|paypal|stripe|binance|okx|coinbase|xueqiu|eastmoney|futu)/.test(
      hay,
    )
  ) {
    return 'finance'
  }
  if (
    /(steam|epicgames|bilibili|netflix|spotify|youtube|playstation|nintendo|xbox|iqiyi|youku|mihoyo|hoyoverse)/.test(
      hay,
    )
  ) {
    return 'entertainment'
  }
  return 'other'
}

function makeDedupKeys(title: string, url: string, username: string): string[] {
  const userNorm = username.trim().toLowerCase()
  const keys: string[] = []
  const host = extractHost(url)
  if (host && userNorm) {
    keys.push(`host:${host}::${userNorm}`)
  }
  const titleNorm = title.trim().toLowerCase()
  if (titleNorm && userNorm) {
    keys.push(`title:${titleNorm}::${userNorm}`)
  }
  return keys
}

export function previewCsvImport(
  csvText: string,
  existingEntries: VaultEntry[],
): CsvImportPreview {
  const matrix = parseCsvMatrix(csvText)
  if (matrix.length < 2) {
    throw new Error('CSV 文件为空或缺少数据行，请确认选择了正确的浏览器密码导出文件')
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase())
  const colIndex = (...names: string[]): number => {
    for (const name of names) {
      const idx = headers.indexOf(name)
      if (idx !== -1) return idx
    }
    return -1
  }

  const isBitwarden =
    headers.includes('login_username') ||
    headers.includes('login_password') ||
    headers.includes('login_uri')

  const isChrome =
    !isBitwarden &&
    headers.includes('url') &&
    headers.includes('username') &&
    headers.includes('password')

  const source: DetectedCsvSource = isBitwarden ? 'bitwarden' : isChrome ? 'chrome' : 'generic'

  const idxTitle = colIndex('name', 'title', '名称', '平台', '网站名称')
  const idxUrl = colIndex('login_uri', 'url', 'website', '网址', '登录地址')
  const idxUsername = colIndex('login_username', 'username', 'account', 'user', '账号', '用户名')
  const idxPassword = colIndex('login_password', 'password', 'pass', '密码')
  const idxNotes = colIndex('notes', 'note', 'comment', '备注')
  const idxTotp = colIndex('login_totp', 'totp', 'otp', '2fa')
  const idxType = colIndex('type')
  const idxFavorite = colIndex('favorite', 'pinned')

  if (idxUsername === -1 && idxPassword === -1) {
    throw new Error(
      '未能识别 CSV 表头列（至少需包含 username/password 或 Bitwarden 的 login_username/login_password）',
    )
  }

  const existingKeys = new Set<string>()
  for (const entry of existingEntries) {
    if (entry.deletedAt) continue
    for (const k of makeDedupKeys(entry.title, entry.url, entry.username)) {
      existingKeys.add(k)
    }
  }

  const batchSeenKeys = new Set<string>()
  const candidates: CsvImportCandidate[] = []
  let duplicateCount = 0
  let skippedCount = 0

  for (let r = 1; r < matrix.length; r += 1) {
    const row = matrix[r]
    const cell = (idx: number) => (idx >= 0 && idx < row.length ? row[idx].trim() : '')

    // Bitwarden 导出可能混有安全笔记/银行卡，只导入 login 类型或未标注 type 的行
    const rowType = cell(idxType).toLowerCase()
    if (isBitwarden && rowType && rowType !== 'login') {
      skippedCount += 1
      continue
    }

    const url = cell(idxUrl)
    const username = cell(idxUsername)
    const password = cell(idxPassword)
    const rawTitle = cell(idxTitle)
    const hostTitle = extractHost(url)
    const title = rawTitle || hostTitle || (username ? `账号 (${username})` : '')

    if (!title || (!username && !password)) {
      skippedCount += 1
      continue
    }

    let notes = cell(idxNotes)
    let totpSecret: string | undefined
    const rawTotp = cell(idxTotp)
    if (rawTotp) {
      if (isValidTotpInput(rawTotp)) {
        totpSecret = rawTotp
      } else {
        notes = notes ? `${notes}\n[原2FA字段] ${rawTotp}` : `[原2FA字段] ${rawTotp}`
      }
    }

    const dedupKeys = makeDedupKeys(title, url, username)
    let isDuplicate = false
    let duplicateReason: string | undefined

    if (dedupKeys.some((k) => existingKeys.has(k))) {
      isDuplicate = true
      duplicateReason = '保险箱中已存在相同账号'
    } else if (dedupKeys.some((k) => batchSeenKeys.has(k))) {
      isDuplicate = true
      duplicateReason = 'CSV 文件内部重复行'
    } else {
      for (const k of dedupKeys) {
        batchSeenKeys.add(k)
      }
    }

    if (isDuplicate) duplicateCount += 1

    const favVal = cell(idxFavorite).toLowerCase()
    const isPinned = favVal === '1' || favVal === 'true'

    candidates.push({
      tempId: `csv-row-${r}`,
      title,
      url,
      username,
      password,
      category: inferCategoryFromEntry(title, url),
      notes,
      totpSecret,
      isPinned,
      isDuplicate,
      duplicateReason,
    })
  }

  return {
    source,
    totalRows: matrix.length - 1,
    candidates,
    newCount: candidates.length - duplicateCount,
    duplicateCount,
    skippedCount,
  }
}

export function materializeImportedEntries(selected: CsvImportCandidate[]): VaultEntry[] {
  const nowIso = new Date().toISOString()
  const today = getTodayDateString()

  return selected.map((item) => {
    const entry: VaultEntry = {
      id: globalThis.crypto.randomUUID(),
      title: item.title,
      url: item.url,
      username: item.username,
      password: item.password,
      category: item.category,
      recoveryInfo: '',
      notes: item.notes,
      lastLoginAt: today,
      remindDays: 0,
      isPinned: item.isPinned,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    if (item.totpSecret) {
      entry.totpSecret = item.totpSecret
    }
    return entry
  })
}
