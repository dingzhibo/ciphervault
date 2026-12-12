import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version?: string
}
const appVersion = pkg.version || '1.4.0'
const buildCommit = (process.env.GITHUB_SHA || process.env.VITE_BUILD_COMMIT || 'dev').slice(0, 7)

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUILD_COMMIT__: JSON.stringify(buildCommit),
  },
  test: {
    environment: 'node',
    globals: true,
  },
})
