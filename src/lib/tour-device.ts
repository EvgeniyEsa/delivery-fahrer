import type { DriverBakery } from "@/lib/product-photos"

export type LocalDelivery = { at: string; shopify: boolean }

export type TourPicks = {
  packing: DriverBakery | null
  taken: Record<string, string[]>
}

export type LocalPhoto = {
  id: string
  day: string
  bakery: DriverBakery
  createdAt: string
  blob: Blob
}

const EMPTY_PICKS: TourPicks = { packing: null, taken: {} }
const staged = new Map<string, LocalPhoto>()

export function stagePhoto(photo: LocalPhoto) {
  staged.set(photo.id, photo)
}

export function discardPhoto(id: string) {
  staged.delete(id)
}

export function stagedPhotos(day?: string) {
  return [...staged.values()].filter((photo) => !day || photo.day === day)
}

export function clearStagedPhotos() {
  staged.clear()
}

function picksKey(day: string) {
  return `tour-picks:${day}`
}

function deliveriesKey(day: string) {
  return `tour-deliveries:${day}`
}

function isBakery(value: unknown): value is DriverBakery {
  return value === "Heidbüchel" || value === "Moss" || value === "Kockartz"
}

export function readPicks(day: string): TourPicks {
  try {
    const raw = localStorage.getItem(picksKey(day))
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== "object") return EMPTY_PICKS
    const taken: Record<string, string[]> = {}
    const source = parsed.taken
    if (source && typeof source === "object") {
      for (const [stopId, keys] of Object.entries(source)) {
        if (!Array.isArray(keys)) continue
        const kept = keys.filter((key) => typeof key === "string")
        if (kept.length > 0) taken[stopId] = kept
      }
    }
    return { packing: isBakery(parsed.packing) ? parsed.packing : null, taken }
  } catch {
    return EMPTY_PICKS
  }
}

export function writePicks(day: string, picks: TourPicks) {
  const empty = !picks.packing && Object.keys(picks.taken).length === 0
  if (empty) localStorage.removeItem(picksKey(day))
  else localStorage.setItem(picksKey(day), JSON.stringify(picks))
}

export function readDeliveries(day: string): Record<string, LocalDelivery> {
  try {
    const raw = localStorage.getItem(deliveriesKey(day))
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== "object") return {}
    const deliveries: Record<string, LocalDelivery> = {}
    for (const [stopId, row] of Object.entries(parsed)) {
      if (!row || typeof row !== "object") continue
      const at = "at" in row && typeof row.at === "string" ? row.at : ""
      const shopify = "shopify" in row && row.shopify === true
      if (at) deliveries[stopId] = { at, shopify }
    }
    return deliveries
  } catch {
    return {}
  }
}

export function rememberDelivery(day: string, stopId: string, row: LocalDelivery) {
  const deliveries = readDeliveries(day)
  deliveries[stopId] = row
  localStorage.setItem(deliveriesKey(day), JSON.stringify(deliveries))
}

export function forgetPastTourDays(today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return
  const keys: string[] = []
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key) keys.push(key)
    }
  } catch {
    return
  }
  const prefixes = ["tour-deliveries:", "tour-picks:", "collected-goods:", "driver-corrections:", "driver-screen:"]
  for (const key of keys) {
    const prefix = prefixes.find((item) => key.startsWith(item))
    if (!prefix) continue
    const day = key.slice(prefix.length)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= today) continue
    if (prefix === "tour-deliveries:" || prefix === "driver-corrections:") {
      const raw = localStorage.getItem(key)
      if (raw && raw !== "{}" && raw !== "[]") continue
    }
    localStorage.removeItem(key)
  }
}

function berlinDay() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date())
}

export { berlinDay }

function screenKey(day: string) {
  return `driver-screen:${day}`
}

export function rememberScreen(day: string, stopId: string) {
  if (!day || !stopId) return
  try {
    localStorage.setItem(screenKey(day), stopId)
  } catch {
    // The open card stays on the page that is already showing.
  }
}

export function readScreen(day: string) {
  try {
    const id = localStorage.getItem(screenKey(day))
    return id && id.length > 0 ? id : null
  } catch {
    return null
  }
}

const SCREEN_HOLD = "driver-hold"

export function screenHeld() {
  try {
    return sessionStorage.getItem(SCREEN_HOLD) === "1"
  } catch {
    return false
  }
}

export function holdScreen() {
  try {
    sessionStorage.setItem(SCREEN_HOLD, "1")
  } catch {
    // The open card is still on the page.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("driver-hold"))
}

export function releaseScreen() {
  try {
    sessionStorage.removeItem(SCREEN_HOLD)
  } catch {
    // The next online check opens the route again.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("driver-live"))
}

const OFFLINE_PREFIXES = ["tour-deliveries:", "tour-picks:", "collected-goods:", "driver-corrections:", "driver-screen:", "tour-acked:"]
const TOUR_CACHE = "driver-tour-v6"
const KEPT_STORES = ["driver-fuel", "driver-day-settle", "driver-pay.json", "driver-days.json"]

export function shiftEndKeeps(store: string) {
  return (
    KEPT_STORES.includes(store) ||
    store.startsWith("driver-day-settled:") ||
    store.startsWith("driver-day-settle")
  )
}

export function shiftEndClears(kind: "local" | "session" | "indexeddb" | "cache", key: string) {
  if (shiftEndKeeps(key)) return false
  if (kind === "local") {
    return OFFLINE_PREFIXES.some((prefix) => key.startsWith(prefix)) || key === "printen-warehouse-taken"
  }
  if (kind === "session") {
    return key.startsWith("tour-leg:") || key === SCREEN_HOLD || key === "driver-screen-day"
  }
  if (kind === "indexeddb") return key === "driver-tour"
  return key === TOUR_CACHE
}

export async function clearOfflineCache() {
  try {
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key) keys.push(key)
    }
    for (const key of keys) {
      if (shiftEndClears("local", key)) {
        localStorage.removeItem(key)
      }
    }
  } catch {
    // Whatever is still open on the page can stay for this visit.
  }
  try {
    const keys: string[] = []
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index)
      if (key) keys.push(key)
    }
    for (const key of keys) {
      if (shiftEndClears("session", key)) {
        sessionStorage.removeItem(key)
      }
    }
  } catch {
    // The hold flag only lasts for this visit.
  }
  clearStagedPhotos()
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("photos", "readwrite")
      tx.objectStore("photos").clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // The photos stay until the next end of shift.
  }
  try {
    if (typeof caches !== "undefined") await caches.delete(TOUR_CACHE)
  } catch {
    // The service worker keeps the last stored tour.
  }
}

function ackedKey(day: string) {
  return `tour-acked:${day}`
}

export function acknowledgeDelivery(day: string, stopId: string) {
  if (!day || !stopId) return
  const ids = readAcknowledged(day)
  ids.add(stopId)
  try {
    localStorage.setItem(ackedKey(day), JSON.stringify([...ids]))
  } catch {
    // The card still has the mark painted on this page.
  }
}

export function readAcknowledged(day: string) {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ackedKey(day)) ?? "[]")
    if (!Array.isArray(parsed)) return new Set<string>()
    return new Set(parsed.filter((id): id is string => typeof id === "string" && id.length > 0))
  } catch {
    return new Set<string>()
  }
}

export function forgetDelivery(day: string, stopId: string) {
  acknowledgeDelivery(day, stopId)
  const deliveries = readDeliveries(day)
  delete deliveries[stopId]
  if (Object.keys(deliveries).length === 0) localStorage.removeItem(deliveriesKey(day))
  else localStorage.setItem(deliveriesKey(day), JSON.stringify(deliveries))
}

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("driver-tour", 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function rememberPhoto(photo: LocalPhoto) {
  stagePhoto(photo)
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("photos", "readwrite")
    tx.objectStore("photos").put(photo)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export async function listLocalPhotos(day?: string) {
  const merged = new Map(stagedPhotos(day).map((photo) => [photo.id, photo]))
  try {
    const db = await openDb()
    const rows = await new Promise<LocalPhoto[]>((resolve, reject) => {
      const tx = db.transaction("photos", "readonly")
      const request = tx.objectStore("photos").getAll()
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : [])
      request.onerror = () => reject(request.error)
    })
    db.close()
    for (const row of rows) {
      if (!row || typeof row.id !== "string" || (day && row.day !== day) || !isBakery(row.bakery)) continue
      if (!merged.has(row.id)) merged.set(row.id, row)
    }
  } catch {
    // The copy taken before the upload is still in memory.
  }
  return [...merged.values()]
}

export async function forgetPhoto(id: string) {
  discardPhoto(id)
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("photos", "readwrite")
      tx.objectStore("photos").delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // The in-memory copy is already gone. The phone copy goes on the next open.
  }
}
