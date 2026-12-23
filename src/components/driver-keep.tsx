"use client"

import { useEffect } from "react"

import { holdDriverScreen, releaseDriverScreen, type DriverWakeLock } from "@/lib/driver-wake"

const CACHE = "driver-tour-v41"
const SHELL = "/driver"

export function DriverKeep() {
  useEffect(() => {
    void keepDriverOnPhone()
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
    const urls = new Set<string>([
      SHELL,
      `${location.pathname}${location.search}`,
      "/driver/manifest.json",
      "/driver/mark-192.png",
      "/driver/mark-512.png",
      "/driver/mark-180.png",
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

async function store(cache: Cache, url: string) {
  const path = url.split("?")[0]
  const tour = path === SHELL
  if (!tour && (await cache.match(url))) return
  const response = await fetch(url, { credentials: "same-origin" })
  if (!response.ok) return
  await cache.put(url, response.clone())
  if (tour) await cache.put(SHELL, response.clone())
}
