// Zoop's service worker. It keeps the app's own files, so that the
// installed app opens at once and without a network. It does not touch
// requests to Zulip servers: messages and uploads always come from the
// server.

const CACHE = 'zoop-v1'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  // The page: the network first, so that a new version shows at once; the
  // kept copy when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        try {
          const response = await fetch(request)
          if (response.ok) await cache.put('/', response.clone())
          return response
        } catch {
          return (await cache.match('/')) ?? Response.error()
        }
      })(),
    )
    return
  }

  // Built files have a content hash in their names and never change: the
  // kept copy first. Other files (icons, the manifest): the kept copy at
  // once, and a fresh one for next time.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const cached = await cache.match(request)
      const fresh = fetch(request).then(async (response) => {
        if (response.ok) await cache.put(request, response.clone())
        return response
      })
      if (cached) {
        if (!url.pathname.startsWith('/assets/')) event.waitUntil(fresh.catch(() => {}))
        return cached
      }
      return fresh
    })(),
  )
})
