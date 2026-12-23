import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { fuelPhotoExists } from "@/lib/driver-fuel-photo"
import {
  EMPTY_PAY,
  KM_MAX,
  METER_MAX,
  USE_MAX,
  fuelEuroFor,
  litersFor,
  meterKm,
  parseMeasure,
  wageFor,
  type BonusKind,
  type DriverBonus,
  type DriverPay,
  type DriverStart,
  type SettledDay,
  type ShiftClose,
} from "@/lib/driver-pay-math"
import { driverBonusesOpen } from "@/lib/driver-calendar"
import { readDriverDays } from "@/lib/driver-days"
import { punctualPoints } from "@/lib/driver-morning"
import { nextDriverSpan, type DriverSpan } from "@/lib/driver-time"
import { fuelPriceFromFill, lastFuelFill } from "@/lib/fuel-fill"
import { listReceipts } from "@/lib/receipt-store"
import { readDataText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("driver-pay.json")
const KINDS = new Set<BonusKind>(["money", "massage", "car"])

export async function readDriverPay(): Promise<DriverPay> {
  try {
    return parsePay(JSON.parse(await readDataText("driver-pay.json")))
  } catch {
    return { ...EMPTY_PAY, bonuses: [], days: {}, starts: {} }
  }
}

export async function readDriverPayWithFuel(): Promise<DriverPay> {
  const pay = await readDriverPay()
  try {
    const fill = lastFuelFill(await listReceipts())
    const price = fill ? fuelPriceFromFill(fill) : null
    if (price != null) return { ...pay, fuelPrice: price }
  } catch {
    return pay
  }
  return pay
}

export async function rememberDriverDay(day: string, input: ShiftClose) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  if (!Number.isInteger(input.minutes) || input.minutes < 0 || input.minutes > 1440) return false
  if (!Number.isFinite(input.earned) || input.earned < 0 || input.earned > 100000) return false
  const pay = await readDriverPay()
  const priced = await readDriverPayWithFuel()
  if (pay.days[day]) return true
  const meterStart = parseMeasure(input.meterStart, METER_MAX)
  const meterEnd = parseMeasure(input.meterEnd, METER_MAX)
  const diff = meterKm(meterStart, meterEnd)
  if (meterStart != null && meterEnd != null && diff == null) return false
  const km = diff ?? parseMeasure(input.km, KM_MAX)
  const per100 = parseMeasure(input.per100, USE_MAX)
  const liters = km != null && per100 != null ? litersFor(km, per100) : null
  const wage = wageFor(input.minutes, pay.hourlyRate)
  const deliveries =
    Number.isInteger(input.deliveries) && input.deliveries >= 0 && input.deliveries <= 500
      ? input.deliveries
      : 0
  pay.days[day] = {
    minutes: input.minutes,
    earned: Math.round(input.earned * 100) / 100,
    km,
    per100,
    liters,
    wage,
    fuelEuro: liters == null ? null : fuelEuroFor(liters, priced.fuelPrice),
    deliveries,
    photo: await fuelPhotoExists(day),
    tips: roundTips(input.tips),
    meterStart,
    meterEnd,
  }
  const keys = Object.keys(pay.days).sort()
  if (keys.length > 400) {
    for (const key of keys.slice(0, keys.length - 400)) delete pay.days[key]
  }
  return writeDriverPay(pay)
}

export async function markFuelPhoto(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const pay = await readDriverPay()
  const row = pay.days[day]
  if (!row) return true
  if (row.photo) return true
  row.photo = true
  return writeDriverPay(pay)
}

export async function writeDriverPay(pay: DriverPay) {
  const body = `${JSON.stringify(parsePay(pay), null, 2)}\n`
  let localOk = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText("driver-pay.json", body)
  return remoteOk || localOk
}

function parsePay(value: unknown): DriverPay {
  if (!value || typeof value !== "object") return { ...EMPTY_PAY, bonuses: [], starts: {} }
  const row = value as Record<string, unknown>
  return {
    hourlyRate: parseRate(row.hourlyRate),
    fuelPrice: parseFuelPrice(row.fuelPrice),
    wearRate: parseFuelPrice(row.wearRate),
    points: parsePoints(row.points),
    bonuses: Array.isArray(row.bonuses) ? row.bonuses.flatMap(parseBonus).slice(0, 200) : [],
    days: parseDays(row.days),
    starts: parseStarts(row.starts),
  }
}

export async function awardDriverStart(day: string, at: Date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(at.getTime())) {
    return { ok: false as const, error: "Der Start wurde nicht gespeichert." }
  }
  const pay = await readDriverPay()
  const existing = pay.starts[day]
  if (pay.days[day]) return { ok: true as const, points: existing?.points ?? 0, total: pay.points }
  const schedule = await readDriverDays()
  const worked = [...Object.keys(pay.days), ...Object.keys(pay.starts)]
  const points = driverBonusesOpen(schedule, worked, day) ? punctualPoints(at) : 0
  const next = nextDriverSpan(existing ? toSpan(existing) : null, at.toISOString(), points)
  if (!next) return { ok: true as const, points: existing?.points ?? 0, total: pay.points }
  pay.starts[day] = next.start
  pay.points = Math.min(999999, pay.points + next.addedPoints)
  const keys = Object.keys(pay.starts).sort()
  if (keys.length > 400) {
    for (const key of keys.slice(0, keys.length - 400)) delete pay.starts[key]
  }
  if (!(await writeDriverPay(pay))) return { ok: false as const, error: "Der Start wurde nicht gespeichert." }
  return { ok: true as const, points: next.start.points, total: pay.points }
}

function toSpan(start: DriverStart): DriverSpan {
  return { at: start.at, points: start.points, until: start.until && start.until > start.at ? start.until : start.at }
}

function parseStarts(value: unknown): Record<string, DriverStart> {
  if (!value || typeof value !== "object") return {}
  const starts: Record<string, DriverStart> = {}
  for (const [day, row] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const at = typeof item.at === "string" ? item.at : ""
    const points = item.points
    if (!at || Number.isNaN(Date.parse(at))) continue
    if (typeof points !== "number" || !Number.isInteger(points) || points < 0 || points > 10) continue
    const until = typeof item.until === "string" && !Number.isNaN(Date.parse(item.until)) ? item.until : ""
    starts[day] = until && until > at ? { at, points, until } : { at, points }
  }
  const keys = Object.keys(starts).sort()
  if (keys.length <= 400) return starts
  return Object.fromEntries(keys.slice(-400).map((key) => [key, starts[key]!]))
}

function parseRate(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 999) return null
  return Math.round(value * 100) / 100
}

function parseFuelPrice(value: unknown) {
  const price = parseRate(value)
  if (price == null || price <= 0 || price > 99) return null
  return price
}

function parseTips(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100000) return null
  return Math.round(value * 100) / 100
}

function roundTips(value: number) {
  return parseTips(value) ?? 0
}

function parseMoney(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100000) return null
  return Math.round(value * 100) / 100
}

function parsePoints(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 999999) return 0
  return value
}

function parseBonus(value: unknown): DriverBonus[] {
  if (!value || typeof value !== "object") return []
  const row = value as Record<string, unknown>
  const id = typeof row.id === "string" ? row.id.trim() : ""
  const day = typeof row.day === "string" ? row.day : ""
  const kind = row.kind
  const note = typeof row.note === "string" ? row.note.trim().slice(0, 80) : ""
  if (!/^[0-9a-f-]{8,80}$/i.test(id)) return []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return []
  if (typeof kind !== "string" || !KINDS.has(kind as BonusKind)) return []
  if (kind === "money") {
    const amount = typeof row.amount === "number" ? row.amount : null
    if (amount == null || !Number.isFinite(amount) || amount <= 0 || amount > 9999) return []
    return [{ id, day, kind, amount: Math.round(amount * 100) / 100, note }]
  }
  if (!note) return []
  return [{ id, day, kind: kind as BonusKind, amount: null, note }]
}

function parseDays(value: unknown): Record<string, SettledDay> {
  if (!value || typeof value !== "object") return {}
  const days: Record<string, SettledDay> = {}
  for (const [day, row] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const minutes = item.minutes
    const earned = item.earned
    if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440) continue
    if (typeof earned !== "number" || !Number.isFinite(earned) || earned < 0 || earned > 100000) continue
    const km = parseMeasure(item.km, KM_MAX)
    const per100 = parseMeasure(item.per100, USE_MAX)
    const deliveries = item.deliveries
    days[day] = {
      minutes,
      earned: Math.round(earned * 100) / 100,
      km,
      per100,
      liters: km != null && per100 != null ? litersFor(km, per100) : null,
      wage: parseMoney(item.wage),
      fuelEuro: parseMoney(item.fuelEuro),
      deliveries:
        typeof deliveries === "number" && Number.isInteger(deliveries) && deliveries >= 0 && deliveries <= 500
          ? deliveries
          : 0,
      photo: item.photo === true,
      tips: parseTips(item.tips),
      meterStart: parseMeasure(item.meterStart, METER_MAX),
      meterEnd: parseMeasure(item.meterEnd, METER_MAX),
    }
  }
  const keys = Object.keys(days).sort()
  if (keys.length <= 400) return days
  return Object.fromEntries(keys.slice(-400).map((key) => [key, days[key]!]))
}
