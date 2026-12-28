import { saveFuelPhoto, saveMeterPhoto, settleDriverDay } from "@/app/driver/actions"
import { summaryStaysOpen } from "@/lib/driver-summary"
import { KM_MAX, METER_MAX, USE_MAX, parseMeasure, type ShiftClose } from "@/lib/driver-pay-math"

const PENDING_KEY = "driver-day-settle"
const SUMMARY_HOLD = "driver-summary-hold"

export function heldSummaryDay() {
  try {
    return sessionStorage.getItem(SUMMARY_HOLD) ?? ""
  } catch {
    return ""
  }
}

export function holdSummary(day: string) {
  try {
    sessionStorage.setItem(SUMMARY_HOLD, day)
  } catch {
    // The sheet still stays for this visit.
  }
}

export function releaseSummary() {
  try {
    sessionStorage.removeItem(SUMMARY_HOLD)
  } catch {
    // Closing the sheet still continues.
  }
}

export function dayIsSettled(day: string) {
  try {
    return localStorage.getItem(`driver-day-settled:${day}`) === "1"
  } catch {
    return false
  }
}

export function rememberSettled(day: string, row: ShiftClose) {
  try {
    const pending = readPending()
    pending[day] = row
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
    localStorage.setItem(`driver-day-settled:${day}`, "1")
  } catch {
    // The screen still clears for this visit.
  }
}

export async function rememberFuelShot(day: string, blob: Blob) {
  const db = await openFuelDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("shots", "readwrite")
    tx.objectStore("shots").put({ day, blob })
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

let settleChain: Promise<unknown> = Promise.resolve()

export function flushSettledDays() {
  const run = settleChain.then(sendSettledDays, sendSettledDays)
  settleChain = run.catch(() => {})
  return run
}

async function sendSettledDays() {
  let left = await flushFuelShots()
  left += await flushMeterShots()
  const pending = readPending()
  const hold = heldSummaryDay()
  for (const [day, row] of Object.entries(pending)) {
    if (summaryStaysOpen(hold, day)) {
      left += 1
      continue
    }
    try {
      const result = await settleDriverDay(day, row)
      if (result.ok) forgetPending(day)
      else left += 1
    } catch {
      left += 1
    }
  }
  return left
}

function readPending(): Record<string, ShiftClose> {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== "object") return {}
    const pending: Record<string, ShiftClose> = {}
    for (const [day, row] of Object.entries(parsed)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !row || typeof row !== "object") continue
      const item = row as Record<string, unknown>
      if (typeof item.minutes !== "number" || typeof item.earned !== "number") continue
      const deliveries = item.deliveries
      pending[day] = {
        minutes: item.minutes,
        earned: item.earned,
        km: parseMeasure(item.km, KM_MAX),
        per100: parseMeasure(item.per100, USE_MAX),
        deliveries:
          typeof deliveries === "number" && Number.isInteger(deliveries) && deliveries >= 0 && deliveries <= 500
            ? deliveries
            : 0,
        tips:
          typeof item.tips === "number" && Number.isFinite(item.tips) && item.tips >= 0 && item.tips <= 100000
            ? Math.round(item.tips * 100) / 100
            : 0,
        meterStart: parseMeasure(item.meterStart, METER_MAX),
        meterEnd: parseMeasure(item.meterEnd, METER_MAX),
      }
    }
    return pending
  } catch {
    return {}
  }
}

function forgetPending(day: string) {
  const pending = readPending()
  delete pending[day]
  try {
    if (Object.keys(pending).length === 0) localStorage.removeItem(PENDING_KEY)
    else localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  } catch {
    // The server already has the day.
  }
}

async function flushMeterShots() {
  let left = 0
  let shots: FuelShot[] = []
  try {
    shots = await listMeterShots()
  } catch {
    return 0
  }
  for (const shot of shots) {
    const match = /^(start|end):(\d{4}-\d{2}-\d{2})$/.exec(shot.day)
    if (!match) continue
    const which = match[1] === "end" ? "end" : "start"
    try {
      const body = new FormData()
      body.set("day", match[2] ?? "")
      body.set("which", which)
      body.set("photo", new File([shot.blob], `${which}.jpg`, { type: "image/jpeg" }))
      const result = await saveMeterPhoto(body)
      if (result.ok) await forgetFuelShot(shot.day)
      else left += 1
    } catch {
      left += 1
    }
  }
  return left
}

async function flushFuelShots() {
  let left = 0
  let shots: FuelShot[] = []
  try {
    shots = await listFuelShots()
  } catch {
    return 0
  }
  for (const shot of shots) {
    try {
      const body = new FormData()
      body.set("day", shot.day)
      body.set("photo", new File([shot.blob], "day.jpg", { type: "image/jpeg" }))
      const result = await saveFuelPhoto(body)
      if (result.ok) await forgetFuelShot(shot.day)
      else left += 1
    } catch {
      left += 1
    }
  }
  return left
}

type FuelShot = { day: string; blob: Blob }

function openFuelDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("driver-fuel", 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains("shots")) db.createObjectStore("shots", { keyPath: "day" })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function listMeterShots() {
  const db = await openFuelDb()
  const rows = await new Promise<FuelShot[]>((resolve, reject) => {
    const tx = db.transaction("shots", "readonly")
    const request = tx.objectStore("shots").getAll()
    request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : [])
    request.onerror = () => reject(request.error)
  })
  db.close()
  return rows.filter((row) => row && /^(start|end):\d{4}-\d{2}-\d{2}$/.test(row.day) && row.blob instanceof Blob)
}

async function listFuelShots() {
  const db = await openFuelDb()
  const rows = await new Promise<FuelShot[]>((resolve, reject) => {
    const tx = db.transaction("shots", "readonly")
    const request = tx.objectStore("shots").getAll()
    request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : [])
    request.onerror = () => reject(request.error)
  })
  db.close()
  return rows.filter((row) => row && /^\d{4}-\d{2}-\d{2}$/.test(row.day) && row.blob instanceof Blob)
}

async function forgetFuelShot(day: string) {
  const db = await openFuelDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("shots", "readwrite")
    tx.objectStore("shots").delete(day)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}
