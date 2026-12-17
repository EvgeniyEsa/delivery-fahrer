const CACHE = "driver-tour-v6"
const SHELL = "/driver"

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE)
        const response = await fetch(SHELL, { credentials: "same-origin" })
        if (response.ok) await cache.put(SHELL, response.clone())
      } catch {
        // The open page stores itself.
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      for (const key of keys) {
        if (key === CACHE) continue
        await caches.delete(key)
      }
      await self.clients.claim()
      const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      await Promise.all(
        pages.map((page) => {
          if (!page.url.includes("/driver")) return Promise.resolve()
          return page.navigate(page.url).catch(() => undefined)
        }),
      )
    })(),
  )
})

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return
  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin) return
  if (/hmr|turbopack|webpack|__nextjs/i.test(url.pathname)) return
  const navigation = request.mode === "navigate" || request.destination === "document"
  if (navigation && !driverPath(url.pathname)) return
  if (navigation) {
    event.respondWith(
      Promise.race([safeDocument(request, url), sleep(6000).then(() => offlinePage())]).catch(() => offlinePage()),
    )
    return
  }
  if (!assetPath(url.pathname)) return
  event.respondWith(safeAsset(request, url).catch(() => emptyAsset()))
})

function assetPath(pathname) {
  return (
    pathname.startsWith("/_next/static") ||
    pathname.startsWith("/brand") ||
    pathname === "/driver/manifest.json" ||
    pathname.startsWith("/driver/mark-") ||
    pathname.startsWith("/driver/icon-") ||
    pathname === "/driver/apple-touch-icon.png"
  )
}

function driverPath(pathname) {
  return pathname === "/driver" || pathname.startsWith("/driver/")
}

async function safeDocument(request, url) {
  const cache = await openCache()
  const cached = await readCached(cache, request, url)
  if (self.navigator && self.navigator.onLine === false) {
    if (cached) return navigationResponse(cached)
    if (driverPath(url.pathname) && cache) {
      const shell = await cache.match(SHELL).catch(() => undefined)
      if (shell) return navigationResponse(shell)
    }
    return offlinePage()
  }
  const flight = load(request, cache, url, true)
  const quick = await Promise.race([flight, sleep(4000)])
  if (quick && quick.ok) return navigationResponse(quick)
  if (cached) return navigationResponse(cached)
  if (driverPath(url.pathname) && cache) {
    const shell = await cache.match(SHELL).catch(() => undefined)
    if (shell) return navigationResponse(shell)
  }
  return offlinePage()
}

async function safeAsset(request, url) {
  const cache = await openCache()
  const cached = await readCached(cache, request, url)
  const flight = load(request, cache, url, false)
  if (!cached) {
    const response = await flight
    return response || emptyAsset()
  }
  const quick = await Promise.race([flight, sleep(2000)])
  if (quick && quick.ok) return quick
  return cached
}

function load(request, cache, url, navigation) {
  return fetch(request)
    .then(async (response) => {
      if (cache && response && response.ok && response.type === "basic") {
        await remember(cache, request, response, navigation, url)
      }
      return navigation ? navigationResponse(response) : response
    })
    .catch(() => null)
}

async function navigationResponse(response) {
  if (!response) return response
  try {
    const headers = new Headers(response.headers)
    headers.delete("cache-control")
    headers.set("Cache-Control", "private, max-age=0")
    return new Response(await response.blob(), {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  } catch {
    return response
  }
}

async function openCache() {
  try {
    return await caches.open(CACHE)
  } catch {
    return null
  }
}

async function readCached(cache, request, url) {
  if (!cache) return undefined
  try {
    return (
      (await cache.match(request)) ||
      (await cache.match(url.pathname + url.search)) ||
      (await cache.match(url.pathname)) ||
      undefined
    )
  } catch {
    return undefined
  }
}

async function remember(cache, request, response, navigation, url) {
  const stored = navigation ? await navigationResponse(response.clone()) : response.clone()
  try {
    await cache.put(request, stored.clone())
  } catch {
    try {
      await cache.put(url.pathname + url.search, stored.clone())
    } catch {
      // The phone keeps whatever was stored before.
    }
  }
  if (navigation && (url.pathname === "/driver" || url.pathname === "/driver/")) {
    try {
      const finalUrl = new URL(response.url)
      if (finalUrl.pathname === "/driver" || finalUrl.pathname === "/driver/") {
        await cache.put(SHELL, stored.clone())
      }
    } catch {
      // The shell from the last good open stays.
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms))
}

function emptyAsset() {
  return new Response("", { status: 204 })
}

function offlinePage() {
  const html = `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Водитель</title>
</head>
<body style="margin:0;background:#3c3f46;color:#fff;font-family:sans-serif;display:flex;min-height:100dvh;align-items:center;justify-content:center;padding:24px">
<p style="font-size:1.25rem;line-height:1.4;text-align:center">Маршрут на телефоне.<br><br>Die Tour ist auf dem Telefon.<br><br><a href="/driver" style="color:#fff">Открыть</a></p>
</body></html>`
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  })
}
