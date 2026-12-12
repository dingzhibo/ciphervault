import { describe, expect, it } from 'vitest'
import {
  compareSemver,
  DIRECT_APK_DOWNLOAD_URL,
  evaluateUpdateFromManifest,
  formatBytes,
  isNativeAppUpdaterAvailable,
  RELEASE_PAGE_URL,
} from '../appUpdate'

describe('rate-limit-free static version manifest updater', () => {
  it('compares semantic versions accurately', () => {
    expect(compareSemver('1.5.1', '1.5.0')).toBeGreaterThan(0)
    expect(compareSemver('1.5.0', '1.5.0')).toBe(0)
    expect(compareSemver('1.4.9', '1.5.0')).toBeLessThan(0)
    expect(compareSemver('v2.0.0', '1.9.9')).toBeGreaterThan(0)
  })

  it('detects newer semver or newer commit under same semver, and stays false when up to date', () => {
    const newerSemver = evaluateUpdateFromManifest(
      { version: '1.5.2', commit: 'abc1234', releaseNotes: 'versioned tag release' },
      '1.5.1',
      '5d30438',
    )
    expect(newerSemver.hasUpdate).toBe(true)
    expect(newerSemver.source).toBe('pages-manifest')

    const sameVerNewCommit = evaluateUpdateFromManifest(
      { version: '1.5.2', commit: 'def5678' },
      '1.5.2',
      'abc1234',
    )
    expect(sameVerNewCommit.hasUpdate).toBe(true)

    const upToDate = evaluateUpdateFromManifest(
      { version: '1.5.2', commit: 'abc1234' },
      '1.5.2',
      'abc1234',
    )
    expect(upToDate.hasUpdate).toBe(false)
  })

  it('uses per-version tag URLs from manifest and falls back to GitHub latest URLs', () => {
    expect(RELEASE_PAGE_URL).toBe('https://github.com/dingzhibo/ciphervault/releases')
    expect(DIRECT_APK_DOWNLOAD_URL).toBe(
      'https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-android.apk',
    )

    const withVersionedUrls = evaluateUpdateFromManifest(
      {
        version: '1.5.2',
        commit: 'abc1234',
        apkDownloadUrl:
          'https://github.com/dingzhibo/ciphervault/releases/download/v1.5.2/CipherVault-android.apk',
        releasePageUrl: 'https://github.com/dingzhibo/ciphervault/releases/tag/v1.5.2',
      },
      '1.5.1',
      '5d30438',
    )
    expect(withVersionedUrls.apkDownloadUrl).toBe(
      'https://github.com/dingzhibo/ciphervault/releases/download/v1.5.2/CipherVault-android.apk',
    )
    expect(withVersionedUrls.releasePageUrl).toBe(
      'https://github.com/dingzhibo/ciphervault/releases/tag/v1.5.2',
    )

    const fallbackUrls = evaluateUpdateFromManifest({ version: '1.5.2' }, '1.5.1', '5d30438')
    expect(fallbackUrls.apkDownloadUrl).toBe(DIRECT_APK_DOWNLOAD_URL)
    expect(fallbackUrls.releasePageUrl).toBe(RELEASE_PAGE_URL)
  })

  it('formats download byte sizes and safely detects non-Android runtime', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(12 * 1024)).toBe('12 KB')
    expect(formatBytes(3.8 * 1024 * 1024)).toBe('3.8 MB')
    expect(isNativeAppUpdaterAvailable()).toBe(false)
  })
})
