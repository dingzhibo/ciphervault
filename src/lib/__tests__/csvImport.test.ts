import { describe, expect, it } from 'vitest'
import {
  materializeImportedEntries,
  parseCsvMatrix,
  previewCsvImport,
} from '../csvImport'
import type { VaultEntry } from '../../types/vault'

const existingEntries: VaultEntry[] = [
  {
    id: 'exist-1',
    title: 'GitHub',
    url: 'https://github.com/login',
    username: 'dingzhibo',
    password: 'old',
    category: 'dev',
    recoveryInfo: '',
    notes: '',
    lastLoginAt: '2026-12-01',
    remindDays: 90,
    isPinned: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
]

describe('Chrome and Bitwarden CSV batch importer', () => {
  it('parses RFC 4180 CSV with quoted commas, escaped quotes, BOM, and multiline notes', () => {
    const csv =
      '\uFEFFname,url,username,password,note\r\n' +
      '"Google, Main",https://accounts.google.com,test@gmail.com,"P@""ss,123","line1\nline2"\r\n'

    const matrix = parseCsvMatrix(csv)
    expect(matrix).toHaveLength(2)
    expect(matrix[1]).toEqual([
      'Google, Main',
      'https://accounts.google.com',
      'test@gmail.com',
      'P@"ss,123',
      'line1\nline2',
    ])
  })

  it('detects Chrome CSV, deduplicates against existing vault and internal duplicates, and infers categories', () => {
    const chromeCsv = [
      'name,url,username,password,note',
      'GitHub,https://github.com/session,dingzhibo,Pass#1,already exists',
      'Steam,https://store.steampowered.com,gamer01,Pass#2,games',
      'Steam Dup,https://store.steampowered.com/login,gamer01,Pass#2,dup in file',
      ',https://mail.qq.com,185510313@qq.com,Pass#3,',
    ].join('\n')

    const preview = previewCsvImport(chromeCsv, existingEntries)
    expect(preview.source).toBe('chrome')
    expect(preview.candidates).toHaveLength(4)
    expect(preview.duplicateCount).toBe(2)
    expect(preview.newCount).toBe(2)

    expect(preview.candidates[0].isDuplicate).toBe(true)
    expect(preview.candidates[1].category).toBe('entertainment')
    expect(preview.candidates[2].isDuplicate).toBe(true)
    expect(preview.candidates[3].title).toBe('mail.qq.com')
    expect(preview.candidates[3].category).toBe('social')

    const materialized = materializeImportedEntries(
      preview.candidates.filter((c) => !c.isDuplicate),
    )
    expect(materialized).toHaveLength(2)
    expect(materialized[0].id).toBeTruthy()
  })

  it('detects Bitwarden CSV, imports valid TOTP secrets, and skips non-login rows', () => {
    const bwCsv = [
      'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp',
      ',1,login,Cloudflare,cdn,,0,https://dash.cloudflare.com,ops@example.com,Cf#Pass99,JBSWY3DPEHPK3PXP',
      ',0,note,WiFi Note,secret wifi,,0,,,,',
    ].join('\n')

    const preview = previewCsvImport(bwCsv, [])
    expect(preview.source).toBe('bitwarden')
    expect(preview.skippedCount).toBe(1)
    expect(preview.candidates).toHaveLength(1)
    expect(preview.candidates[0].totpSecret).toBe('JBSWY3DPEHPK3PXP')
    expect(preview.candidates[0].isPinned).toBe(true)
    expect(preview.candidates[0].category).toBe('dev')
  })
})
