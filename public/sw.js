const CACHE_NAME = 'routehq-shell-v1'
const APP_SHELL = new URL('./', self.location).toString()

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(APP_SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith('routehq-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key)),
    )),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  if (request.mode !== 'navigate') return

  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(CACHE_NAME)
    return (await cache.match(APP_SHELL)) || Response.error()
  }))
})
