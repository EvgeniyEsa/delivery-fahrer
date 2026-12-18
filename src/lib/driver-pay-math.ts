export type BonusKind = "money" | "massage" | "car"

export type DriverBonus = {
  id: string
  day: string
  kind: BonusKind
  amount: number | null
  note: string
}

export type SettledDay = {
  minutes: number
  earned: number
  km: number | null
  per100: number | null
  liters: number | null
  wage: number | null
  fuelEuro: number | null
  deliveries: number
  photo: boolean
  tips: number | null
  meterStart: number | null
  meterEnd: number | null
}

export type ShiftClose = {
  minutes: number
  earned: number
  km: number | null
  per100: number | null
  deliveries: number
  tips: number
  meterStart: number | null
  meterEnd: number | null
}

export type DriverStart = {
  at: string
  points: number
  until?: string
}

export type DriverPay = {
  hourlyRate: number | null
  fuelPrice: number | null
  wearRate: number | null
  points: number
  bonuses: DriverBonus[]
  days: Record<string, SettledDay>
  starts: Record<string, DriverStart>
}

export type DriverDayPay = {
  hourlyRate: number | null
  fuelPrice: number | null
  wearRate: number | null
  points: number
  bonuses: DriverBonus[]
  settled: SettledDay | null
}

export const EMPTY_PAY: DriverPay = {
  hourlyRate: null,
  fuelPrice: null,
  wearRate: null,
  points: 0,
  bonuses: [],
  days: {},
  starts: {},
}

export const KM_MAX = 2000
export const USE_MAX = 40
export const METER_MAX = 9999999

export function driverDayPay(pay: DriverPay, day: string, bonusesOpen = true): DriverDayPay {
  return {
    hourlyRate: pay.hourlyRate,
    fuelPrice: pay.fuelPrice,
    wearRate: pay.wearRate,
    points: pay.points,
    bonuses: bonusesOpen ? pay.bonuses.filter((bonus) => bonus.day === day) : [],
    settled: pay.days[day] ?? null,
  }
}

export function driveMinutes(times: string[]) {
  const stamps = times.map((time) => Date.parse(time)).filter((stamp) => Number.isFinite(stamp))
  if (stamps.length < 2) return 0
  return Math.max(0, Math.round((Math.max(...stamps) - Math.min(...stamps)) / 60000))
}

export function formatDriveSpan(minutes: number) {
  const safe = Math.max(0, Math.floor(minutes))
  const hours = Math.floor(safe / 60)
  const rest = safe % 60
  if (hours === 0) return `${rest} min`
  if (rest === 0) return `${hours} h`
  return `${hours} h ${rest} min`
}

export function wageFor(minutes: number, hourlyRate: number | null) {
  if (hourlyRate == null) return null
  return Math.round(((hourlyRate * minutes) / 60) * 100) / 100
}

export function formatPayEuro(amount: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(amount)
}

export function bonusesOn(pay: { bonuses: DriverBonus[] }, day: string) {
  return pay.bonuses.filter((bonus) => bonus.day === day)
}

export function parseMeasure(value: unknown, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max) return null
  return Math.round(value * 10) / 10
}

export function measureFromText(raw: string, max: number) {
  const cleaned = raw.trim().replace(/\s/g, "").replace(",", ".")
  if (!/^\d+(\.\d)?$/.test(cleaned)) return null
  return parseMeasure(Number(cleaned), max)
}

export function litersFor(km: number, per100: number) {
  return Math.round(((km * per100) / 100) * 10) / 10
}

export function meterKm(start: number | null, end: number | null) {
  if (start == null || end == null) return null
  const diff = Math.round((end - start) * 10) / 10
  if (diff < 0 || diff > KM_MAX) return null
  return diff
}

export function wearEuroFor(km: number | null, rate: number | null) {
  if (km == null || rate == null) return null
  return Math.round(km * rate * 100) / 100
}

export function fuelEuroFor(liters: number, price: number | null) {
  if (price == null) return null
  return Math.round(liters * price * 100) / 100
}

export function tourCost(wage: number | null, fuelEuro: number | null) {
  if (wage == null || fuelEuro == null) return null
  return Math.round((wage + fuelEuro) * 100) / 100
}

export type DriverDayStat = {
  day: string
  minutes: number
  earned: number
  tips: number | null
}

export function driverHistory(pay: DriverPay, live: DriverDayStat[]) {
  const byDay = new Map<string, DriverDayStat>()
  for (const [day, row] of Object.entries(pay.days)) {
    byDay.set(day, { day, minutes: row.minutes, earned: row.earned, tips: row.tips })
  }
  for (const row of live) {
    const existing = byDay.get(row.day)
    if (!existing) byDay.set(row.day, row)
    else if (existing.tips == null) existing.tips = row.tips
  }
  return [...byDay.values()].sort((left, right) => (left.day < right.day ? 1 : -1))
}

export function perDelivery(cost: number | null, deliveries: number) {
  if (cost == null || deliveries <= 0) return null
  return Math.round((cost / deliveries) * 100) / 100
}

export function formatMeasure(value: number) {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value)
}

export function moneyBonusTotal(bonuses: DriverBonus[]) {
  return bonuses.reduce((sum, bonus) => {
    if (bonus.kind !== "money" || bonus.amount == null) return sum
    return Math.round((sum + bonus.amount) * 100) / 100
  }, 0)
}
