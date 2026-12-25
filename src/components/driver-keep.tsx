"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

import { holdDriverScreen, releaseDriverScreen, type DriverWakeLock } from "@/lib/driver-wake"

const CACHE = "driver-tour"
let tourRefreshStarted = false
const SHELL = "/driver"

export function DriverKeep() {
  const router = useRouter()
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
    if (tourRefreshStarted || typeof navigator === "undefined" || navigator.onLine === false) return
    tourRefreshStarted = true
    const refresh = () => router.refresh()
    if (document.body.getAttribute("data-driver-tour-open") === "ready") {
      window.setTimeout(refresh, 0)
      return
    }
    refresh()
  }, [router])
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return
    function refreshOpenTour() {
      if (navigator.onLine === false) return
      router.refresh()
    }
    navigator.serviceWorker.addEventListener("controllerchange", refreshOpenTour)
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", refreshOpenTour)
    }
  }, [router])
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
    const urls = new Set<string>([
      SHELL,
      `${location.pathname}${location.search}`,
      "/driver/manifest.json?v=45",
      "/driver/mark-192.png?v=45",
      "/driver/mark-512.png?v=45",
      "/driver/mark-180.png?v=45",
    ])
    for (const entry of performance.getEntriesByType("resource")) {
      const url = new URL(entry.name)
      if (url.origin !== location.origin) continue
      if (
        url.pathname.startsWith("/_next/static") ||
        url.pathname.startsWith("/brand") ||
        url.pathname === "/driver" ||
        url.pathname.startsWith("/driver/")
      ) {
        urls.add(`${url.pathname}${url.search}`)
      }
    }
    await Promise.all([...urls].map((url) => store(cache, url).catch(() => {})))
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
  const path = url.split("?")[0]
  const tour = path === SHELL
  if (!tour && (await cache.match(url))) return
  const response = await fetch(url, { credentials: "same-origin" })
  if (!response.ok) return
  await cache.put(url, response.clone())
  if (tour) await cache.put(SHELL, response.clone())
}
