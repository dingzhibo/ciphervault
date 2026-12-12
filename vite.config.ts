import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version?: string
}
const appVersion = pkg.version || '1.7.1'
const buildCommit = (process.env.GITHUB_SHA || process.env.VITE_BUILD_COMMIT || 'dev').slice(0, 7)
const releaseNotes = (process.env.VITE_RELEASE_NOTES || '').trim()

/**
 * 构建生产包时在 dist/version.json 自动生成静态版本清单，
 * 供客户端走 GitHub Pages CDN 检查更新，彻底规避 api.github.com 匿名 IP 403 限流。
 */
function emitVersionManifestPlugin(): Plugin {
  return {
    name: 'emit-version-manifest',
    apply: 'build',
    closeBundle() {
      const tagName = `v${appVersion.replace(/^v/i, '')}`
      const manifest = {
        version: appVersion,
        commit: buildCommit,
        builtAt: new Date().toISOString(),
        releaseNotes,
        apkDownloadUrl: `https://github.com/dingzhibo/ciphervault/releases/download/${tagName}/CipherVault-android.apk`,
        releasePageUrl: `https://github.com/dingzhibo/ciphervault/releases/tag/${tagName}`,
      }
      writeFileSync(
        resolve(process.cwd(), 'dist/version.json'),
        `${JSON.stringify(manifest, null, 2)}\n`,
        'utf-8',
      )
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), emitVersionManifestPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUILD_COMMIT__: JSON.stringify(buildCommit),
  },
  test: {
    environment: 'node',
    globals: true,
  },
})
