import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.7.1'
export const BUILD_COMMIT = typeof __BUILD_COMMIT__ !== 'undefined' ? __BUILD_COMMIT__ : 'dev'

export const STATIC_VERSION_MANIFEST_URL = 'https://dingzhibo.github.io/ciphervault/version.json'
export const RELEASE_PAGE_URL = 'https://github.com/dingzhibo/ciphervault/releases'
export const DIRECT_APK_DOWNLOAD_URL =
  'https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-android.apk'
const GITHUB_RELEASE_API_URL =
  'https://api.github.com/repos/dingzhibo/ciphervault/releases/latest'

export interface StaticVersionManifest {
  version: string
  commit?: string
  builtAt?: string
  releaseNotes?: string
  apkDownloadUrl?: string
  releasePageUrl?: string
}

export interface AppUpdateCheckResult {
  currentVersion: string
  currentCommit: string
  latestTitle: string
  latestCommit: string | null
  latestVersion: string | null
  publishedAt: string | null
  releaseNotes: string
  apkDownloadUrl: string
  releasePageUrl: string
  apkSizeMb: string | null
  hasUpdate: boolean
  source: 'pages-manifest' | 'github-api'
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => Number(n) || 0)
  const pb = b.replace(/^v/i, '').split('.').map((n) => Number(n) || 0)
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

export function evaluateUpdateFromManifest(
  manifest: StaticVersionManifest,
  currentVersion: string = APP_VERSION,
  currentCommit: string = BUILD_COMMIT,
): AppUpdateCheckResult {
  const latestVersion = manifest.version?.replace(/^v/i, '').trim() || null
  const latestCommit = manifest.commit?.trim().slice(0, 7) || null
  const normalizedCurrentCommit = currentCommit.trim().slice(0, 7)

  let hasUpdate = false
  if (latestVersion && compareSemver(latestVersion, currentVersion) > 0) {
    hasUpdate = true
  } else if (
    latestVersion &&
    compareSemver(latestVersion, currentVersion) === 0 &&
    latestCommit &&
    latestCommit !== 'dev' &&
    normalizedCurrentCommit !== 'dev' &&
    latestCommit !== normalizedCurrentCommit
  ) {
    hasUpdate = true
  }

  const titleSuffix = latestCommit ? ` (${latestCommit})` : ''
  return {
    currentVersion,
    currentCommit: normalizedCurrentCommit,
    latestTitle: `CipherVault Android v${latestVersion ?? currentVersion}${titleSuffix}`,
    latestCommit,
    latestVersion,
    publishedAt: manifest.builtAt ?? null,
    releaseNotes: manifest.releaseNotes?.trim() || '',
    apkDownloadUrl: manifest.apkDownloadUrl || DIRECT_APK_DOWNLOAD_URL,
    releasePageUrl: manifest.releasePageUrl || RELEASE_PAGE_URL,
    apkSizeMb: null,
    hasUpdate,
    source: 'pages-manifest',
  }
}

async function fetchWithTimeout(url: string, init: RequestInit | undefined, timeoutMs: number) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    window.clearTimeout(timer)
  }
}

async function fetchFromStaticManifest(): Promise<AppUpdateCheckResult> {
  // 纯静态无预检 CORS GET 请求，零限流、永不触发 api.github.com HTTP 403
  const resp = await fetchWithTimeout(
    `${STATIC_VERSION_MANIFEST_URL}?t=${Date.now()}`,
    undefined,
    8000,
  )
  if (!resp.ok) {
    throw new Error(`静态版本清单返回 HTTP ${resp.status}`)
  }
  const manifest = (await resp.json()) as Partial<StaticVersionManifest>
  if (!manifest || typeof manifest.version !== 'string' || !manifest.version.trim()) {
    throw new Error('静态版本清单格式无效')
  }
  return evaluateUpdateFromManifest(manifest as StaticVersionManifest)
}

async function fetchFromGitHubApiFallback(): Promise<AppUpdateCheckResult> {
  const resp = await fetchWithTimeout(
    GITHUB_RELEASE_API_URL,
    { headers: { Accept: 'application/vnd.github+json' } },
    8000,
  )
  if (resp.status === 403) {
    throw new Error('GitHub API 匿名配额已用尽（HTTP 403），可直接点击下方链接前往 Releases 下载')
  }
  if (resp.status === 404) {
    throw new Error('尚未发布 Android Release，请等待云端构建完成')
  }
  if (!resp.ok) {
    throw new Error(`GitHub 接口返回 HTTP ${resp.status}`)
  }

  const data = (await resp.json()) as {
    tag_name?: string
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
  const versionMatch = /v(\d+\.\d+\.\d+)/i.exec(`${data.tag_name || ''} ${title} ${body}`)
  const latestVersion = versionMatch ? versionMatch[1] : null
  const commitMatch = /\(([0-9a-f]{7,40})\)|Commit:\s*`?([0-9a-f]{7,40})`?/i.exec(
    `${title}\n${body}`,
  )
  const latestCommit = (commitMatch?.[1] || commitMatch?.[2] || '').slice(0, 7) || null
  const apkAsset = data.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk'))
  const apkDownloadUrl =
    apkAsset?.browser_download_url || data.html_url || DIRECT_APK_DOWNLOAD_URL
  const apkSizeMb =
    typeof apkAsset?.size === 'number' && apkAsset.size > 0
      ? `${(apkAsset.size / (1024 * 1024)).toFixed(1)} MB`
      : null

  const evaluated = evaluateUpdateFromManifest({
    version: latestVersion ?? APP_VERSION,
    commit: latestCommit ?? undefined,
    builtAt: data.published_at,
    releaseNotes: body,
    apkDownloadUrl,
    releasePageUrl: data.html_url || RELEASE_PAGE_URL,
  })

  return {
    ...evaluated,
    latestTitle: title,
    apkSizeMb,
    source: 'github-api',
  }
}

export interface NativeUpdateDownloadProgress {
  status: 'connecting' | 'downloading' | 'downloaded'
  downloadedBytes: number
  totalBytes: number
  percent: number
}

export interface NativeUpdateInstallResult {
  status: 'installing' | 'permission_required'
  fileName: string
  sizeBytes: number
}

interface AppUpdaterPluginInterface {
  canRequestPackageInstalls(): Promise<{ granted: boolean }>
  openInstallPermissionSettings(): Promise<{ opened: boolean }>
  cancelDownload(): Promise<{ cancelled: boolean }>
  downloadAndInstall(options: {
    url: string
    version?: string
  }): Promise<NativeUpdateInstallResult>
  installDownloaded(options: { fileName: string }): Promise<NativeUpdateInstallResult>
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (progress: NativeUpdateDownloadProgress) => void,
  ): Promise<PluginListenerHandle>
}

const AppUpdater = registerPlugin<AppUpdaterPluginInterface>('AppUpdater')

export function isNativeAppUpdaterAvailable(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable('AppUpdater')
    )
  } catch {
    return false
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export async function downloadAndInstallUpdate(
  url: string,
  version: string | null | undefined,
  onProgress?: (progress: NativeUpdateDownloadProgress) => void,
): Promise<NativeUpdateInstallResult> {
  if (!isNativeAppUpdaterAvailable()) {
    throw new Error('当前环境不支持应用内自动安装，请使用浏览器下载 APK')
  }

  let listener: PluginListenerHandle | null = null
  if (onProgress) {
    listener = await AppUpdater.addListener('downloadProgress', onProgress)
  }

  try {
    return await AppUpdater.downloadAndInstall({
      url,
      version: version || 'latest',
    })
  } finally {
    if (listener) {
      await listener.remove().catch(() => {})
    }
  }
}

export async function installDownloadedApk(fileName: string): Promise<NativeUpdateInstallResult> {
  if (!isNativeAppUpdaterAvailable()) {
    throw new Error('当前环境不支持应用内自动安装')
  }
  return await AppUpdater.installDownloaded({ fileName })
}

export async function openInstallPermissionSettings(): Promise<void> {
  if (!isNativeAppUpdaterAvailable()) return
  await AppUpdater.openInstallPermissionSettings()
}

export async function cancelAppUpdateDownload(): Promise<void> {
  if (!isNativeAppUpdaterAvailable()) return
  await AppUpdater.cancelDownload()
}

export async function checkForAppUpdate(): Promise<AppUpdateCheckResult> {
  try {
    return await fetchFromStaticManifest()
  } catch (primaryErr) {
    try {
      return await fetchFromGitHubApiFallback()
    } catch (fallbackErr) {
      if (
        (primaryErr instanceof DOMException && primaryErr.name === 'AbortError') ||
        (fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError')
      ) {
        throw new Error('连接更新服务器超时，请检查网络或点击下方手动前往 Releases 下载')
      }
      throw fallbackErr instanceof Error
        ? fallbackErr
        : new Error('检查更新失败，可点击下方链接手动前往 Releases 下载')
    }
  }
}
