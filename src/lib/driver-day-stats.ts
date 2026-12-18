import { berlinDayOf } from "./driver-time.ts"

export type DriverStatsDay = {
  day: string
  minutes: number | null
  km: number | null
  deliveries: number
  stops: number
  clients: number
}

export type DriverStatsTotal = {
  minutes: number | null
  km: number | null
  deliveries: number
  stops: number
  clients: number
}

export type DriverDayStats = {
  days: DriverStatsDay[]
  total: DriverStatsTotal
}

type Settled = {
  minutes: number
  km: number | null
  deliveries: number
}

type Start = {
  at: string
  until?: string
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"]

export function filterDriverStats(stats: DriverDayStats, filter: { month?: string; day?: string }): DriverDayStats {
  const month = numberIn(filter.month, 1, 12)
  const day = numberIn(filter.day, 1, 31)
  const days = stats.days.filter((row) => {
    const parts = row.day.split("-")
    if (month != null && Number(parts[1]) !== month) return false
    if (day != null && Number(parts[2]) !== day) return false
    return true
  })
  return { days, total: totalOf(days) }
}

export function statsMonths() {
  return MONTHS.map((name, index) => ({ value: String(index + 1), name }))
}

function numberIn(raw: string | undefined, min: number, max: number) {
  if (!raw || !/^\d{1,2}$/.test(raw)) return null
  const value = Number(raw)
  if (value < min || value > max) return null
  return value
}

export function isClientStop(id: string) {
  return !id.startsWith("pick:") && !id.startsWith("self:")
}

export function clientKey(id: string) {
  if (id.startsWith("sub:")) return id.split(":")[1] || id
  return id
}

export function dayOfStop(id: string, at: string) {
  const match = id.match(/:(\d{4}-\d{2}-\d{2})$/)
  if (match?.[1]) return match[1]
  const stamp = Date.parse(at)
  if (!Number.isFinite(stamp)) return ""
  return berlinDayOf(new Date(stamp))
}

export function formatDriverHours(minutes: number | null) {
  if (minutes == null) return "—"
  const safe = Math.max(0, Math.floor(minutes))
  const hours = Math.floor(safe / 60)
  const rest = safe % 60
  if (hours === 0) return `${rest} мин`
  if (rest === 0) return `${hours} ч`
  return `${hours} ч ${rest} мин`
}

export function formatDriverDay(day: string) {
  const [year, month, date] = day.split("-")
  if (!year || !month || !date) return day
  return `${date}.${month}.${year}`
}

export function driverDayStats(input: {
  days: Record<string, Settled>
  starts: Record<string, Start>
  times: Record<string, string>
  plans: Record<string, { stopIds: string[] }>
}): DriverDayStats {
  const live = new Map<string, { stops: Set<string>; clients: Set<string>; confirmed: Set<string>; stamps: string[] }>()

  function row(day: string) {
    const current = live.get(day)
    if (current) return current
    const created = { stops: new Set<string>(), clients: new Set<string>(), confirmed: new Set<string>(), stamps: [] as string[] }
    live.set(day, created)
    return created
  }

  for (const [id, at] of Object.entries(input.times)) {
    if (!isClientStop(id)) continue
    const day = dayOfStop(id, at)
    if (!DAY.test(day)) continue
    const current = row(day)
    current.confirmed.add(id)
    current.stops.add(id)
    current.clients.add(clientKey(id))
    if (typeof at === "string") current.stamps.push(at)
  }

  for (const [day, plan] of Object.entries(input.plans)) {
    if (!DAY.test(day)) continue
    const current = row(day)
    for (const id of plan.stopIds) {
      if (!isClientStop(id)) continue
      current.stops.add(id)
      current.clients.add(clientKey(id))
    }
  }

  const days = new Set([...Object.keys(input.days), ...Object.keys(input.starts), ...live.keys()])
  const rows: DriverStatsDay[] = []
  for (const day of [...days].filter((item) => DAY.test(item)).sort()) {
    const settled = input.days[day]
    const start = input.starts[day]
    const current = live.get(day)
    const minutes = minutesFor(settled, start, current?.stamps ?? [])
    const worked = minutes != null || Boolean(settled && (settled.deliveries > 0 || settled.km != null)) || Boolean(current && current.confirmed.size > 0) || Boolean(start)
    if (!worked) continue
    rows.push({
      day,
      minutes,
      km: settled?.km ?? null,
      deliveries: typeof settled?.deliveries === "number" ? settled.deliveries : (current?.confirmed.size ?? 0),
      stops: current?.stops.size ?? 0,
      clients: current?.clients.size ?? 0,
    })
  }

  return { days: rows, total: totalOf(rows) }
}

function minutesFor(settled: Settled | undefined, start: Start | undefined, stamps: string[]) {
  if (typeof settled?.minutes === "number") return settled.minutes
  const from = Date.parse(start?.at || "")
  const until = Date.parse(start?.until || "")
  if (Number.isFinite(from) && Number.isFinite(until) && until >= from) return Math.round((until - from) / 60000)
  const parsed = stamps.map((item) => Date.parse(item)).filter((stamp) => Number.isFinite(stamp))
  if (parsed.length < 2) return null
  return Math.round((Math.max(...parsed) - Math.min(...parsed)) / 60000)
}

function totalOf(rows: DriverStatsDay[]): DriverStatsTotal {
  let minutes = 0
  let minuteDays = 0
  let km = 0
  let kmDays = 0
  let deliveries = 0
  let stops = 0
  let clients = 0
  for (const row of rows) {
    if (row.minutes != null) {
      minutes += row.minutes
      minuteDays += 1
    }
    if (row.km != null) {
      km += row.km
      kmDays += 1
    }
    deliveries += row.deliveries
    stops += row.stops
    clients += row.clients
  }
  return {
    minutes: minuteDays > 0 ? minutes : null,
    km: kmDays > 0 ? Math.round(km * 10) / 10 : null,
    deliveries,
    stops,
    clients,
  }
}
