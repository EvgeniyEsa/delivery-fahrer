const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function pauseGuideDays(cells: Array<string | null>, min: string, max: string) {
  const open = cells.filter((day): day is string => {
    if (!day) return false
    return day >= min && day <= max
  })
  if (open.length < 2) return []
  return [open[0], open[open.length - 1]]
}

export function pauseGuideRange(from: string, to: string) {
  if (!ISO_DATE.test(from) || !ISO_DATE.test(to)) return []
  const start = from <= to ? from : to
  const end = from <= to ? to : from
  const days: string[] = []
  let current = start
  while (current <= end) {
    days.push(current)
    current = nextIsoDay(current)
    if (!current) break
  }
  return days
}

function nextIsoDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return ""
  const next = new Date(Date.UTC(year, month - 1, day + 1))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`
}
