export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.4.0'
export const BUILD_COMMIT = typeof __BUILD_COMMIT__ !== 'undefined' ? __BUILD_COMMIT__ : 'dev'

const RELEASE_API_URL =
  'https://api.github.com/repos/dingzhibo/ciphervault/releases/tags/android-latest'
const FALLBACK_RELEASE_PAGE = 'https://github.com/dingzhibo/ciphervault/releases/tag/android-latest'

export interface AppUpdateCheckResult {
  currentVersion: string
  currentCommit: string
  latestTitle: string
  latestCommit: string | null
  latestVersion: string | null
  publishedAt: string | null
  releaseNotes: string
  apkDownloadUrl: string
  apkSizeMb: string | null
  hasUpdate: boolean
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => Number(n) || 0)
  const pb = b.replace(/^v/i, '').split('.').map((n) => Number(n) || 0)
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

export async function checkForAppUpdate(): Promise<AppUpdateCheckResult> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 8000)

  try {
    const resp = await fetch(RELEASE_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    })

    if (resp.status === 404) {
      throw new Error('尚未发布 Android Release，请等待云端 Build Android APK 构建完成')
    }
    if (!resp.ok) {
      throw new Error(`检查更新失败（GitHub 返回 HTTP ${resp.status}）`)
    }

    const data = (await resp.json()) as {
      name?: string
      body?: string
      published_at?: string
      html_url?: string
      assets?: Array<{
        name?: string
        browser_download_url?: string
        size?: number
      }>
    }

    const title = data.name || 'CipherVault Android 最新版'
    const body = data.body || ''

    const versionMatch = /v(\d+\.\d+\.\d+)/i.exec(`${title} ${body}`)
    const latestVersion = versionMatch ? versionMatch[1] : null

    const commitMatch = /\(([0-9a-f]{7,40})\)|Commit:\s*`?([0-9a-f]{7,40})`?/i.exec(
      `${title}\n${body}`,
    )
    const latestCommit = (commitMatch?.[1] || commitMatch?.[2] || '').slice(0, 7) || null

    const apkAsset = data.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk'))
    const apkDownloadUrl =
      apkAsset?.browser_download_url || data.html_url || FALLBACK_RELEASE_PAGE
    const apkSizeMb =
      typeof apkAsset?.size === 'number' && apkAsset.size > 0
        ? `${(apkAsset.size / (1024 * 1024)).toFixed(1)} MB`
        : null

    let hasUpdate = false
    if (latestVersion && compareSemver(latestVersion, APP_VERSION) > 0) {
      hasUpdate = true
    } else if (
      latestCommit &&
      BUILD_COMMIT !== 'dev' &&
      !BUILD_COMMIT.startsWith(latestCommit) &&
      !latestCommit.startsWith(BUILD_COMMIT.slice(0, 7))
    ) {
      hasUpdate = true
    }

    return {
      currentVersion: APP_VERSION,
      currentCommit: BUILD_COMMIT.slice(0, 7),
      latestTitle: title,
      latestCommit,
      latestVersion,
      publishedAt: data.published_at ?? null,
      releaseNotes: body,
      apkDownloadUrl,
      apkSizeMb,
      hasUpdate,
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('连接 GitHub 超时，请检查网络后重试')
    }
    throw err instanceof Error ? err : new Error('检查更新失败')
  } finally {
    window.clearTimeout(timeout)
  }
}
