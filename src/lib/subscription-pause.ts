import { todayInBerlin } from "@/lib/delivery-date"

export type SubscriptionPause = {
  from: string
  to: string
  savedBy?: "client" | "office"
  savedName?: string
}

export type PauseAuthor = { savedBy: "office" } | { savedBy: "client"; savedName: string }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function readPauses(value: unknown): SubscriptionPause[] {
  if (!Array.isArray(value)) return []
  return mergePauses(
    value.flatMap((item) => {
      if (!item || typeof item !== "object") return []
      const pause = item as { from?: unknown; to?: unknown; savedBy?: unknown; savedName?: unknown }
      const from = typeof pause.from === "string" ? pause.from : ""
      const to = typeof pause.to === "string" ? pause.to : ""
      if (!ISO_DATE.test(from) || !ISO_DATE.test(to) || from > to) return []
      return [withAuthor({ from, to }, pause)]
    }),
  )
}

export function dayIsPaused(pauses: SubscriptionPause[] | undefined, day: string) {
  return (pauses ?? []).some((pause) => day >= pause.from && day <= pause.to)
}

export function mergePauses(pauses: SubscriptionPause[]) {
  const sorted = pauses
    .filter((pause) => ISO_DATE.test(pause.from) && ISO_DATE.test(pause.to) && pause.from <= pause.to)
    .map((pause) => stamp(pause))
    .sort(
      (left, right) =>
        left.from.localeCompare(right.from) ||
        left.to.localeCompare(right.to) ||
        authorKey(left).localeCompare(authorKey(right)),
    )
  const groups = new Map<string, SubscriptionPause[]>()
  for (const pause of sorted) {
    const key = authorKey(pause)
    const merged = groups.get(key) ?? []
    const last = merged.at(-1)
    if (!last || pause.from > nextDay(last.to)) merged.push({ ...pause })
    else if (pause.to > last.to) last.to = pause.to
    groups.set(key, merged)
  }
  return [...groups.values()]
    .flat()
    .sort((left, right) => left.from.localeCompare(right.from) || left.to.localeCompare(right.to))
}

export function addPause(pauses: SubscriptionPause[], from: string, to: string, author?: PauseAuthor) {
  const [start, end] = from <= to ? [from, to] : [to, from]
  const incoming = stamp({ from: start, to: end, ...author })
  const rest = pauses.filter((pause) => pause.from !== start || pause.to !== end)
  return mergePauses([...rest, incoming])
}

export function pauseSavedLabel(pause: SubscriptionPause, locale: "de" | "ru") {
  if (pause.savedBy === "office") return locale === "ru" ? "Сохранил офис" : "Gespeichert vom Büro"
  if (pause.savedBy !== "client") return ""
  const name = pause.savedName?.trim()
  if (locale === "ru") return name ? `Сохранил ${name}` : "Сохранил клиент"
  return name ? `Gespeichert von ${name}` : "Gespeichert vom Kunden"
}

export function removePause(pauses: SubscriptionPause[], from: string, to: string) {
  return pauses.filter((pause) => pause.from !== from || pause.to !== to)
}

export function pauseWindow(today = todayInBerlin()) {
  const [yearText, monthText, dayText] = today.split("-")
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  if (!year || !month || !day) return { min: today, max: today }
  const horizon = new Date(Date.UTC(year + 1, month - 1, day))
  const endMonth = horizon.getUTCMonth()
  const last = new Date(Date.UTC(horizon.getUTCFullYear(), endMonth + 1, 0)).getUTCDate()
  const max = `${horizon.getUTCFullYear()}-${String(endMonth + 1).padStart(2, "0")}-${String(last).padStart(2, "0")}`
  return { min: today, max }
}

export function validPauseRange(from: string, to: string, min: string, max: string) {
  return ISO_DATE.test(from) && ISO_DATE.test(to) && from <= to && from >= min && to <= max
}

export function daysInPauses(pauses: SubscriptionPause[] | undefined, min: string, max: string) {
  const days: string[] = []
  for (const pause of pauses ?? []) {
    const start = pause.from < min ? min : pause.from
    const end = pause.to > max ? max : pause.to
    if (start > end) continue
    for (let day = start; day <= end; day = nextDay(day)) days.push(day)
  }
  return days
}

function withAuthor(
  pause: SubscriptionPause,
  raw: { savedBy?: unknown; savedName?: unknown },
): SubscriptionPause {
  if (raw.savedBy === "office") return { ...pause, savedBy: "office" }
  if (raw.savedBy !== "client") return pause
  const savedName = typeof raw.savedName === "string" ? raw.savedName.trim().slice(0, 120) : ""
  return savedName ? { ...pause, savedBy: "client", savedName } : { ...pause, savedBy: "client" }
}

function stamp(pause: SubscriptionPause): SubscriptionPause {
  return withAuthor(pause, pause)
}

function authorKey(pause: SubscriptionPause) {
  return `${pause.savedBy ?? ""}\0${pause.savedName ?? ""}`
}

function nextDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  const date = new Date(Date.UTC(year, month - 1, day + 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`
}
