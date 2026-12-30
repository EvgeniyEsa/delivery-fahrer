const CACHE = "driver-tour"
const SHELL = "/driver"
const CRITICAL = [
  SHELL,
  "/driver/manifest.json?v=45",
  "/driver/mark-192.png?v=45",
  "/driver/mark-512.png?v=45",
  "/driver/mark-180.png?v=45",
  "/driver/apple-touch-icon.png?v=45",
  "/driver/icon-192.png?v=45",
  "/driver/icon-512.png?v=45",
  "/driver/mark-512-maskable.png?v=45",
  "/driver-favicon-boot.js",
  "/brand/brotli-mark.png",
]

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE)
        await precacheCritical(cache)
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
      await self.clients.claim()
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
    let finish = () => {}
    event.waitUntil(new Promise((resolve) => (finish = resolve)))
    const saving = []
    event.respondWith(
      safeDocument(request, url, saving)
        .catch(() => offlinePage())
        .finally(() => {
          Promise.all(saving).then(finish, finish)
        }),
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
    pathname === "/driver/mark-512-maskable.png" ||
    pathname.startsWith("/driver/icon-") ||
    pathname === "/driver/apple-touch-icon.png" ||
    pathname === "/driver-favicon-boot.js" ||
    pathname === "/brand/brotli-mark.png"
  )
}

function driverPath(pathname) {
  return pathname === "/driver" || pathname.startsWith("/driver/")
}

async function precacheCritical(cache) {
  // The open page stores the tour itself, so installing does not build it again.
  await Promise.all(CRITICAL.filter((url) => url !== SHELL).map((url) => store(cache, url)))
  const shell = await cache.match(SHELL)
  if (!shell) return
  const html = await shell.clone().text()
  const assets = [...html.matchAll(/\/_next\/static\/[^"'\\\s>]+/g)].map((match) => match[0])
  await Promise.all([...new Set(assets)].map((url) => store(cache, url)))
}

async function store(cache, url) {
  try {
    const response = await fetch(url, { credentials: "same-origin" })
    if (response.ok) await cache.put(url, response.clone())
  } catch {
    // The next open tries again.
  }
}

async function safeDocument(request, url, saving) {
  const cache = await openCache()
  const cached = await readCached(cache, request, url)
  if (!(self.navigator && self.navigator.onLine === false)) {
    const online = await load(request, cache, url, true, saving)
    if (online && online.ok) return navigationResponse(online)
  }
  if (cached) return navigationResponse(cached)
  if ((url.pathname === "/driver" || url.pathname === "/driver/") && cache) {
    const shell = await cache.match(SHELL).catch(() => undefined)
    if (shell) return navigationResponse(shell)
  }
  return offlinePage()
}

async function safeAsset(request, url) {
  const cache = await openCache()
  const cached = await readCached(cache, request, url)
  const flight = load(request, cache, url, false)
  if (cached) {
    flight.catch(() => {})
    return cached
  }
  const response = await flight
  return response || emptyAsset()
}

function load(request, cache, url, navigation, saving) {
  return fetch(request)
    .then(async (response) => {
      if (cache && response && response.ok && response.type === "basic") {
        const saved = remember(cache, request, response, navigation, url)
        if (saving) saving.push(saved.catch(() => {}))
        else await saved
      }
      return navigation ? navigationResponse(response) : response
    })
    .catch(() => null)
}

function navigationResponse(response) {
  if (!response) return response
  try {
    const headers = new Headers(response.headers)
    headers.delete("cache-control")
    headers.set("Cache-Control", "private, max-age=0")
    return new Response(response.body, {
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

async function matchOne(cache, request, url) {
  if (!cache) return undefined
  return (
    (await cache.match(request)) ||
    (await cache.match(url.pathname + url.search)) ||
    (await cache.match(url.pathname)) ||
    undefined
  )
}

async function readCached(cache, request, url) {
  try {
    const current = await matchOne(cache, request, url)
    if (current) return current
    const keys = await caches.keys()
    for (const key of keys) {
      if (!key.startsWith("driver-tour-") || key === CACHE) continue
      const older = await caches.open(key)
      const found = await matchOne(older, request, url)
      if (found) return found
    }
    return undefined
  } catch {
    return undefined
  }
}

async function remember(cache, request, response, navigation, url) {
  const stored = navigation ? navigationResponse(response.clone()) : response.clone()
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

function emptyAsset() {
  return new Response("", { status: 204 })
}

function offlinePage() {
  const html = `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Водитель</title>
<script src="/driver-favicon-boot.js"></script>
</head>
<body style="margin:0;background:#fafafa;color:#18181b;font-family:sans-serif;padding:24px">
<p data-driver-shell="" style="font-size:0.95rem;color:#71717a;margin:0 0 12px">Загрузка тура</p>
<div style="height:64px;border-radius:12px;background:#fff;border:1px solid #e4e4e7;margin-bottom:8px"></div>
<div style="height:64px;border-radius:12px;background:#f4f4f5;margin-bottom:8px"></div>
<div style="height:64px;border-radius:12px;background:#fff;border:1px solid #e4e4e7;margin-bottom:16px"></div>
<p style="font-size:1.05rem;line-height:1.4">Маршрут на телефоне.<br><br>Die Tour ist auf dem Telefon.<br><br><a href="/driver" style="color:#18181b">Открыть</a></p>
</body></html>`
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  })
}
