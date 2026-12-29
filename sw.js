const CACHE_NAME = "ciphervault-static-v3.10.0-a88235d"
const CORE_SHELL_URLS = ['./', './index.html', './manifest.webmanifest', './icon.svg']
const PRECACHE_ASSET_URLS = ["./assets/BindingsView-CP1eQ0DF.js","./assets/CloudAuthModal-CkQsnY1N.js","./assets/CommandPaletteModal-CnIQEbEP.js","./assets/ConflictMergeModal-DwkRVanJ.js","./assets/EntryModal-Dl9E_s_B.js","./assets/GeneratorView-CLvvbC6o.js","./assets/ImportCsvModal-CrvOQBrR.js","./assets/ImportTotpMigrationModal-ucQgRrEY.js","./assets/LandingPage-BqT5jL1-.js","./assets/LegalDocumentModal-BCWdMD7o.js","./assets/PasswordHealthView-iswtAzrF.js","./assets/QrScannerModal-D9JExo34.js","./assets/QrTransferReceiveModal-ByhGbM0W.js","./assets/QrTransferSendModal-DnL6D6jJ.js","./assets/SettingsBackupSection-BBcVLZjA.js","./assets/SettingsSnapshotsSection-BzTRgw8h.js","./assets/SettingsView-r_ukDGOo.js","./assets/ShareEntryModal-BqWZpDub.js","./assets/ShareViewerPage-CeJOFulZ.js","./assets/VaultDashboard-CvhZZvNU.js","./assets/WifiQrModal-D2yVCBDD.js","./assets/appUpdate-zmVgJJaQ.js","./assets/arrow-right-DmGuTmbN.js","./assets/camera-DHOZP5U4.js","./assets/cryptoWorker-BXb1G_tI.js","./assets/csvExport-LPwClbPG.js","./assets/emergencyKit-B9IuhzpS.js","./assets/en-D3zt6EdA.js","./assets/external-link-C9Qdo4YD.js","./assets/file-spreadsheet-DVEGQp8W.js","./assets/file-text-CVAOUZNz.js","./assets/git-merge-0tMHFSy-.js","./assets/googleAuthMigration-hm9EsB1u.js","./assets/heart-pulse-DC9kE1mm.js","./assets/home--pcIgfT1.js","./assets/jsQR-DncnFkNN.js","./assets/landingRoute-BaqCW7Oh.css","./assets/landingRoute-C8Vr-Pj2.js","./assets/lock-DCS2gS1s.js","./assets/mail-B7u2UWt_.js","./assets/main-Ds4GbIAz.js","./assets/passwordGenerator-BP22FjEI.js","./assets/passwordHealth-DmqiyqLz.js","./assets/plus-UZMr5OG3.js","./assets/qrTransfer-BaOJ_OaN.js","./assets/shield-CyHYMtWz.js","./assets/shield-alert-D4NyBzU0.js","./assets/smartphone-ddTmePUO.js","./assets/sparkles-D-jlHQuE.js","./assets/square-B23QZ2KW.js","./assets/structuredExport-1ulEosPy.js","./assets/totp-aNHEB02f.js","./assets/trash-2-DBZMtRjK.js","./assets/vendor-supabase-CTcyI1pr.js","./assets/wifi-B0E0o2Yg.js","./assets/x-CNLHQXxW.js","./home.html","./privacy.html","./terms.html","./privacy-en.html","./terms-en.html"]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(CORE_SHELL_URLS)
        if (PRECACHE_ASSET_URLS.length > 0) {
          await Promise.allSettled(PRECACHE_ASSET_URLS.map((assetUrl) => cache.add(assetUrl)))
        }
      })
      .then(() => self.skipWaiting()),
  )
})

// 按 CacheStorage 规范的创建顺序保留最近一代历史缓存（N-1），使尚未刷新的已打开标签页仍可命中上一版懒加载分包，清理更早的 N-2+ 缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        const oldKeys = keys.filter(
          (key) => key.startsWith('ciphervault-static-') && key !== CACHE_NAME,
        )
        const staleToDelete = oldKeys.length > 1 ? oldKeys.slice(0, -1) : []
        return Promise.all(staleToDelete.map((key) => caches.delete(key)))
      })
      .then(() => self.clients.claim()),
  )
})

function isCacheableStaticAsset(pathname) {
  return (
    pathname.includes('/assets/') ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.css') ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.woff2') ||
    pathname.endsWith('.webmanifest')
  )
}

function isStandaloneStaticPage(pathname) {
  return (
    pathname.endsWith('/home.html') ||
    pathname.endsWith('/privacy.html') ||
    pathname.endsWith('/terms.html') ||
    pathname.endsWith('/privacy-en.html') ||
    pathname.endsWith('/terms-en.html')
  )
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }

  // 严格安全边界：绝不缓存任何跨源请求（Supabase / GitHub API / HIBP）或动态 version.json
  if (url.origin !== self.location.origin) return
  if (url.pathname.endsWith('/version.json') || url.pathname === '/version.json') return

  // 页面导航走 Network-First：独立静态页（官网/隐私政策/用户协议）单独按 URL 缓存，绝不覆盖主应用 ./index.html 离线壳
  if (request.mode === 'navigate') {
    if (isStandaloneStaticPage(url.pathname)) {
      const pageCacheKey = `${url.origin}${url.pathname}`
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone()
              void caches.open(CACHE_NAME).then((cache) => cache.put(pageCacheKey, copy))
            }
            return response
          })
          .catch(async () => {
            const curCache = await caches.open(CACHE_NAME)
            const curMatch = await curCache.match(pageCacheKey)
            if (curMatch) return curMatch
            const fallback = await caches.match(pageCacheKey)
            return fallback || Response.error()
          }),
      )
      return
    }

    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone()
            void caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy))
          }
          return response
        })
        .catch(async () => {
          const curCache = await caches.open(CACHE_NAME)
          const curMatch = (await curCache.match('./index.html')) || (await curCache.match('./'))
          if (curMatch) return curMatch
          const cached = await caches.match('./index.html')
          return cached || caches.match('./') || Response.error()
        }),
    )
    return
  }

  // 同源带哈希静态资源走 Cache-First：优先当前版本缓存，未命中时回退至保留的 N-1 缓存，最后走网络
  if (isCacheableStaticAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const curCache = await caches.open(CACHE_NAME)
        const curHit = await curCache.match(request)
        if (curHit) return curHit
        const legacyHit = await caches.match(request)
        if (legacyHit) return legacyHit
        const response = await fetch(request)
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone()
          void curCache.put(request, copy)
        }
        return response
      })(),
    )
  }
})
