import { describe, expect, it } from 'vitest'
import { compareSemver, evaluateUpdateFromManifest } from '../appUpdate'

describe('rate-limit-free static version manifest updater', () => {
  it('compares semantic versions accurately', () => {
    expect(compareSemver('1.5.1', '1.5.0')).toBeGreaterThan(0)
    expect(compareSemver('1.5.0', '1.5.0')).toBe(0)
    expect(compareSemver('1.4.9', '1.5.0')).toBeLessThan(0)
    expect(compareSemver('v2.0.0', '1.9.9')).toBeGreaterThan(0)
  })

  it('detects newer semver or newer commit under same semver, and stays false when up to date', () => {
    const newerSemver = evaluateUpdateFromManifest(
      { version: '1.5.1', commit: 'abc1234', releaseNotes: 'fix update' },
      '1.4.0',
      'cfea77a',
    )
    expect(newerSemver.hasUpdate).toBe(true)
    expect(newerSemver.source).toBe('pages-manifest')

    const sameVerNewCommit = evaluateUpdateFromManifest(
      { version: '1.5.1', commit: 'def5678' },
      '1.5.1',
      'abc1234',
    )
    expect(sameVerNewCommit.hasUpdate).toBe(true)

    const upToDate = evaluateUpdateFromManifest(
      { version: '1.5.1', commit: 'abc1234' },
      '1.5.1',
      'abc1234',
    )
    expect(upToDate.hasUpdate).toBe(false)
  })
})
