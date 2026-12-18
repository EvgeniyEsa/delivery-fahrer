const FUTURE_MS = 5 * 60 * 1000
const PAST_MS = 36 * 60 * 60 * 1000

export type DriverSpan = {
  at: string
  points: number
  until: string
}

export function berlinDayOf(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(date)
}

export function keptDeliveryTime(existing: string | undefined, proposed: string | undefined, now = Date.now()) {
  const next = acceptableDriverTime(proposed, now)
  if (!existing) return next ?? new Date(now).toISOString()
  if (!next) return existing
  return next < existing ? next : existing
}

export function acceptableDriverTime(at: string | undefined, now = Date.now()) {
  if (!at) return null
  const stamp = Date.parse(at)
  if (!Number.isFinite(stamp)) return null
  if (stamp > now + FUTURE_MS) return null
  if (now - stamp > PAST_MS) return null
  return new Date(stamp).toISOString()
}

export function nextDriverSpan(
  existing: DriverSpan | null,
  atIso: string,
  pointsForThisTime: number,
): { start: DriverSpan; addedPoints: number } | null {
  const stamp = Date.parse(atIso)
  if (!Number.isFinite(stamp)) return null
  const iso = new Date(stamp).toISOString()
  const points = pointsForThisTime === 1 ? 1 : 0
  if (!existing) return { start: { at: iso, points, until: iso }, addedPoints: points }
  const until = existing.until > existing.at ? existing.until : existing.at
  const earlier = iso < existing.at
  const later = iso > until
  let nextPoints = existing.points
  let added = 0
  if (earlier && existing.points === 0 && points === 1) {
    nextPoints = 1
    added = 1
  }
  if (!earlier && !later) return null
  return {
    start: {
      at: earlier ? iso : existing.at,
      points: nextPoints,
      until: later ? iso : until,
    },
    addedPoints: added,
  }
}

export function spanStamps(
  times: string[],
  start: { at?: string | null; until?: string | null } | null | undefined,
) {
  if (!start) return times
  const extra = [start.at, start.until].filter((value): value is string => Boolean(value))
  return extra.length === 0 ? times : [...times, ...extra]
}
