import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.dingzhibo.ciphervault',
  appName: 'CipherVault',
  webDir: 'dist',
  backgroundColor: '#09090B',
  server: {
    // 强制 HTTPS 安全上下文，确保 WebView 内 Web Crypto API 100% 可用
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#09090B',
    allowMixedContent: false,
  },
}

export default config
