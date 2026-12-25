const WEEKDAY_LABELS = [
  "Alle weiteren Sonntage",
  "Alle weiteren Montage",
  "Alle weiteren Dienstage",
  "Alle weiteren Mittwoche",
  "Alle weiteren Donnerstage",
  "Alle weiteren Freitage",
  "Alle weiteren Samstage",
]

export function remainingWeekdayLabel(day: string) {
  return WEEKDAY_LABELS[weekday(day)] ?? "Alle weiteren Tage"
}

export function sameWeekdayOrderDays(
  day: string,
  min: string,
  max: string,
  skip: (date: string) => boolean = () => false,
) {
  if (!isIso(day) || !isIso(min) || !isIso(max) || day < min || day > max) return []
  const wanted = weekday(day)
  const days: string[] = []
  for (let cursor = day; cursor <= max; cursor = addDay(cursor)) {
    if (weekday(cursor) !== wanted || skip(cursor)) continue
    days.push(cursor)
  }
  return days
}

function weekday(day: string) {
  return new Date(`${day}T12:00:00Z`).getUTCDay()
}

function isIso(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day)
}

function addDay(day: string) {
  const [year, month, date] = day.split("-").map(Number)
  const next = new Date(Date.UTC(year, month - 1, date + 1, 12))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`
}
