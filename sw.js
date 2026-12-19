const CACHE_NAME = 'ciphervault-static-v3.2.0'
const CORE_SHELL_URLS = ['./', './index.html', './manifest.webmanifest', './icon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_SHELL_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('ciphervault-static-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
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
            const cached = await caches.match(pageCacheKey)
            return cached || Response.error()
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
          const cached = await caches.match('./index.html')
          return cached || caches.match('./') || Response.error()
        }),
    )
    return
  }

  // 同源带哈希静态资源走 Cache-First
  if (isCacheableStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone()
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
          }
          return response
        })
      }),
    )
  }
})
