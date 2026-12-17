const DAY = /^\d{4}-\d{2}-\d{2}$/

export const DRIVER_CALENDAR_MONTHS = 12

export function shiftDriverMonth(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return month
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

export function driverMonthCells(month: string) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return []
  const first = new Date(Date.UTC(year, monthNumber - 1, 1))
  const offset = (first.getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const cells: Array<string | null> = Array.from({ length: offset }, () => null)
  for (let day = 1; day <= count; day += 1) {
    cells.push(`${month}-${String(day).padStart(2, "0")}`)
  }
  return cells
}

export function driverCalendarBounds(today: string) {
  const min = addDriverMonths(today, -DRIVER_CALENDAR_MONTHS)
  const max = addDriverMonths(today, DRIVER_CALENDAR_MONTHS)
  return { min, max, minMonth: min.slice(0, 7), maxMonth: max.slice(0, 7) }
}

export type DriverCalendarMark = "worked" | "selected" | "open"

export function driverCalendarMark(day: string, today: string, dates: string[]): DriverCalendarMark {
  if (!dates.includes(day)) return "open"
  return day < today ? "worked" : "selected"
}

export function driverDayFollowsRequest(requested: string | undefined, lookingBack: boolean) {
  return Boolean(requested) || lookingBack
}

export function mergeDriverDays(existing: string[], submitted: string[], today: string, max: string) {
  const past = existing.filter((day) => DAY.test(day) && day < today)
  const upcoming = submitted.filter((day) => DAY.test(day) && day >= today && day <= max)
  return [...new Set([...past, ...upcoming])].sort()
}

export function sameDayList(left: string[], right: string[]) {
  if (left.length !== right.length) return false
  const first = [...left].sort()
  const second = [...right].sort()
  return first.every((day, index) => day === second[index])
}

export function missedConfirmedDays(
  dates: string[],
  worked: string[],
  today: string,
  committedOn: string | null,
) {
  if (!committedOn || !DAY.test(committedOn) || !DAY.test(today)) return []
  const done = new Set(worked.filter((day) => DAY.test(day)))
  return dates
    .filter((day) => DAY.test(day) && day >= committedOn && day < today && !done.has(day))
    .sort()
}

export function driverBonusesOpen(
  days: { chosen: boolean; dates: string[]; committedOn: string | null },
  worked: string[],
  today: string,
) {
  if (!days.chosen || !days.committedOn) return true
  return missedConfirmedDays(days.dates, worked, today, days.committedOn).length === 0
}

function addDriverMonths(isoDate: string, months: number) {
  if (!DAY.test(isoDate)) return isoDate
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  const shifted = new Date(Date.UTC(year, month - 1 + months, 1))
  const last = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate()
  const clamped = Math.min(day, last)
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`
}
