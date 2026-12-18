const EXPAND_CHARS = 220
const EXPAND_LINES = 4
const PREVIEW_CHARS = 180
const PREVIEW_LINES = 2

export function letterStamp(at: number, date: string) {
  if (Number.isFinite(at) && at > 0) return at
  const parsed = Date.parse(date)
  return Number.isFinite(parsed) ? parsed : 0
}

export function letterDayKey(at: number) {
  if (!at) return ""
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(at))
}

export function letterDayLabel(at: number) {
  if (!at) return "без даты"
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Berlin",
    day: "numeric",
    month: "long",
  }).format(new Date(at))
}

export function letterClock(at: number) {
  if (!at) return "—"
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at))
}

export function letterNeedsExpand(body: string) {
  const text = body.trim()
  if (!text) return false
  return text.length > EXPAND_CHARS || text.split("\n").length > EXPAND_LINES
}

export function letterPreview(body: string) {
  const text = body.trim()
  if (!text) return "В письме нет текста."
  const lines = text.split("\n")
  const head = lines.slice(0, PREVIEW_LINES).join("\n").trim()
  const clipped = head.length > PREVIEW_CHARS ? `${head.slice(0, PREVIEW_CHARS).trim()}…` : head
  if (clipped === text) return clipped
  return clipped.endsWith("…") ? clipped : `${clipped}…`
}

export function groupLettersByDay<T extends { at: number; date: string }>(letters: T[]) {
  const groups: { key: string; label: string; letters: T[] }[] = []
  for (const letter of letters) {
    const stamp = letterStamp(letter.at, letter.date)
    const key = letterDayKey(stamp) || "none"
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.letters.push(letter)
    else groups.push({ key, label: letterDayLabel(stamp), letters: [letter] })
  }
  return groups
}
