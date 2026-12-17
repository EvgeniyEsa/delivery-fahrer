import { splitPrintedOrder, type OrderQuantity } from "@/lib/order-changes"

export const BISMARCK_SUBSCRIBER_ID = "f95481a9-ec47-4a79-8136-0a4fef277b7f"

type Line = OrderQuantity & { article?: string }

export function splitBismarckLines<T extends Line>(
  orderDay: string,
  lines: T[],
  versions: Array<{ at: string | null; lines: T[] }>,
  earlierDays: Array<{ day: string; lines: T[] }>,
) {
  if (versions.length > 0) {
    const printed = splitPrintedOrder(orderDay, versions)
    if (printed.additions.length > 0) return printed
  }
  if (!isSaturday(orderDay)) return { main: lines, additions: [] as T[] }
  const usual = weekdayBaseline(orderDay, lines, earlierDays)
  if (!usual) return { main: lines, additions: [] as T[] }
  return surplusOver(lines, usual)
}

function isSaturday(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(`${day}T12:00:00Z`).getUTCDay() === 6
}

function weekdayBaseline<T extends Line>(orderDay: string, saturday: T[], earlierDays: Array<{ day: string; lines: T[] }>) {
  const saturdayRolls = rollPieces(saturday)
  let bestDay = ""
  let best: T[] | null = null
  for (const day of earlierDays) {
    if (day.day >= orderDay || isSaturday(day.day) || day.lines.length === 0) continue
    if (rollPieces(day.lines) > saturdayRolls) continue
    if (day.day <= bestDay) continue
    bestDay = day.day
    best = day.lines
  }
  return best
}

function surplusOver<T extends Line>(current: T[], usual: T[]) {
  const base = new Map(usual.map((line) => [line.name, line.quantity]))
  const main: T[] = []
  const additions: T[] = []
  for (const line of current) {
    const kept = Math.min(line.quantity, base.get(line.name) ?? 0)
    const extra = line.quantity - kept
    if (kept > 0) main.push({ ...line, quantity: kept })
    if (extra > 0) additions.push({ ...line, quantity: extra })
  }
  return { main, additions }
}

function rollPieces(lines: Line[]) {
  return lines.reduce((sum, line) => {
    if (!/brötchen|croissant|knacker/i.test(line.name)) return sum
    return sum + Math.max(0, line.quantity)
  }, 0)
}
