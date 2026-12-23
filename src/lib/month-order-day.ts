import type { MonthOrderDay } from "./month-orders.ts"

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

export function monthOrderDayOpen(day: string) {
  if (!ISO_DAY.test(day)) return false
  const [year, month, date] = day.split("-").map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, date))
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === date
}

export function extendMonthOrderPeriod(from: string, to: string, day: string) {
  if (!monthOrderDayOpen(day) || !monthOrderDayOpen(from) || !monthOrderDayOpen(to)) return { from, to }
  return {
    from: day < from ? day : from,
    to: day > to ? day : to,
  }
}

export function mergeMonthOrderDays(server: MonthOrderDay[], local: MonthOrderDay[]) {
  const merged = new Map(server.map((day) => [dayKey(day), day]))
  for (const day of local) {
    const current = merged.get(dayKey(day))
    merged.set(dayKey(day), current ? { ...current, quantities: { ...day.quantities } } : day)
  }
  return [...merged.values()].sort(
    (left, right) => left.day.localeCompare(right.day) || left.address.localeCompare(right.address, "de"),
  )
}

function dayKey(day: MonthOrderDay) {
  return `${day.subscriberId}|${day.day}`
}
