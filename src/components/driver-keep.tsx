"use client"

import { useEffect } from "react"

import { DRIVER_SHELL as SHELL, driverAssetToKeep, driverPagesToKeep } from "@/lib/driver-keep-plan"
import { holdDriverScreen, releaseDriverScreen, type DriverWakeLock } from "@/lib/driver-wake"

const CACHE = "driver-tour"
const controlledAtOpen =
  typeof navigator !== "undefined" && "serviceWorker" in navigator && Boolean(navigator.serviceWorker.controller)

export function DriverKeep() {
  useEffect(() => {
    let cancelled = false
    async function warmCache() {
      const already = await tourBundleCached()
      if (already) document.body.setAttribute("data-driver-bundle", "cached")
      syncFavicon()
      await keepDriverOnPhone()
      if (cancelled) return
      document.body.setAttribute("data-driver-caches", "ready")
      document.body.setAttribute("data-driver-bundle", "cached")
      syncFavicon()
    }
    void warmCache()
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => {
    let lock: DriverWakeLock | null = null
    let stopped = false

    async function hold() {
      if (stopped || document.visibilityState !== "visible") return
      const next = await holdDriverScreen(navigator)
      if (stopped) {
        await releaseDriverScreen(next)
        return
      }
      lock = next
    }

    function onVisible() {
      if (document.visibilityState === "visible") void hold()
    }

    void hold()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stopped = true
      document.removeEventListener("visibilitychange", onVisible)
      void releaseDriverScreen(lock)
    }
  }, [])
  return null
}

function syncFavicon() {
  const boot = (window as Window & { __driverFavicon?: { sync?: () => void } }).__driverFavicon
  boot?.sync?.()
}

async function tourBundleCached() {
  if (!("caches" in window)) return false
  const keys = await caches.keys()
  return keys.some((key) => key === CACHE || key.startsWith("driver-tour-"))
}

async function keepDriverOnPhone() {
  if (!("serviceWorker" in navigator) || !("caches" in window)) return
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(
      registrations
        .filter((registration) => {
          const script = registration.active?.scriptURL ?? ""
          const scope = new URL(registration.scope).pathname
          return script.endsWith("/driver/sw.js") || (script.endsWith("/driver-sw.js") && scope === "/")
        })
        .map((registration) => registration.unregister()),
    )
    await navigator.serviceWorker.register("/driver-sw.js", { scope: "/driver" })
  } catch {
    // The page still stores itself below.
  }
  try {
    const cache = await caches.open(CACHE)
    await copyEarlierTourCaches(cache)
    const page = `${location.pathname}${location.search}`
    const navigation = performance.getEntriesByType("navigation")[0]
    const pages = driverPagesToKeep({
      pathname: location.pathname,
      search: location.search,
      navigationUrl: navigation?.name ?? null,
      controlled: controlledAtOpen,
      online: !(navigator.onLine === false),
      shellCached: Boolean(await cache.match(SHELL)),
      pageCached: Boolean(await cache.match(page)),
    })
    const urls = new Set<string>([
      "/driver/manifest.json?v=45",
      "/driver/mark-192.png?v=45",
      "/driver/mark-512.png?v=45",
      "/driver/mark-180.png?v=45",
    ])
    for (const entry of performance.getEntriesByType("resource")) {
      const asset = driverAssetToKeep(entry.name, location.origin)
      if (asset) urls.add(asset)
    }
    await Promise.all([
      ...pages.map((url) => storePage(cache, url).catch(() => {})),
      ...[...urls].map((url) => store(cache, url).catch(() => {})),
    ])
  } catch {
    // Offline: the last stored tour stays.
  }
}

async function copyEarlierTourCaches(cache: Cache) {
  const keys = await caches.keys()
  for (const key of keys) {
    if (!key.startsWith("driver-tour-") || key === CACHE) continue
    const older = await caches.open(key)
    for (const request of await older.keys()) {
      if (await cache.match(request)) continue
      const stored = await older.match(request)
      if (stored) await cache.put(request, stored.clone())
    }
  }
}

async function store(cache: Cache, url: string) {
  if (await cache.match(url)) return
  const response = await fetch(url, { credentials: "same-origin" })
  if (!response.ok) return
  await cache.put(url, response.clone())
}

async function storePage(cache: Cache, url: string) {
  const response = await fetch(url, { credentials: "same-origin" })
  if (!response.ok) return
  await cache.put(url, response.clone())
  if (url.split("?")[0] === SHELL && url !== SHELL) await cache.put(SHELL, response.clone())
}
