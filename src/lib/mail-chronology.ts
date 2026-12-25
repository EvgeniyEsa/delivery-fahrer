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

export function correspondentAddress(header: string) {
  const emails = header.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []
  const unique = [...new Set(emails.map((item) => item.toLowerCase()))].sort()
  if (unique.length > 0) return unique.join(",")
  const raw = header.trim().toLowerCase()
  return raw || "unknown"
}

export function correspondentLabel(header: string) {
  const trimmed = header.replace(/\s+/g, " ").trim()
  const name = trimmed.replace(/<[^>]*>/g, "").replaceAll('"', "").trim()
  if (name && !name.includes("@")) return name
  const address = correspondentAddress(trimmed)
  if (address !== "unknown") return address.split(",")[0] ?? address
  return trimmed || "без адреса"
}

export function letterFolder(letter: { folder?: "inbox" | "sent" }) {
  return letter.folder === "sent" ? "sent" : "inbox"
}

export function letterKey(letter: { uid: string; folder?: "inbox" | "sent" }) {
  return `${letterFolder(letter)}:${letter.uid}`
}

export function groupConversation<
  T extends { at: number; date: string; from: string; to: string; folder?: "inbox" | "sent" },
>(letters: T[]) {
  const buckets = new Map<string, { key: string; label: string; letters: T[]; newest: number }>()
  for (const letter of letters) {
    const header = letterFolder(letter) === "sent" ? letter.to : letter.from
    const key = correspondentAddress(header)
    const stamp = letterStamp(letter.at, letter.date)
    const current = buckets.get(key)
    if (current) {
      current.letters.push(letter)
      if (stamp >= current.newest) {
        current.newest = stamp
        current.label = correspondentLabel(header)
      }
    } else {
      buckets.set(key, { key, label: correspondentLabel(header), letters: [letter], newest: stamp })
    }
  }
  return [...buckets.values()]
    .sort((left, right) => right.newest - left.newest || left.key.localeCompare(right.key))
    .map((group) => ({
      key: group.key,
      label: group.label,
      letters: [...group.letters].sort(
        (left, right) => letterStamp(right.at, right.date) - letterStamp(left.at, left.date),
      ),
    }))
}

export function threadsForFolder<T extends { folder?: "inbox" | "sent" }>(
  threads: { key: string; label: string; letters: T[] }[],
  list: "inbox" | "sent",
) {
  return threads.filter((thread) => thread.letters.some((letter) => letterFolder(letter) === list))
}

export function visibleThreadLetters<T>(letters: T[], expanded: boolean) {
  if (expanded || letters.length <= 1) return letters
  return letters.slice(0, 1)
}

export function threadHasHiddenLetters(letters: unknown[], expanded: boolean) {
  return !expanded && letters.length > 1
}

export function senderLetterCount(letters: unknown[]) {
  return letters.length
}

export function filterLettersBySearch<T extends { from: string; to: string; subject: string }>(
  letters: T[],
  query: string,
) {
  const needle = query.trim().toLowerCase()
  if (!needle) return letters
  return letters.filter((letter) =>
    [letter.from, letter.to, letter.subject].some((value) => value.toLowerCase().includes(needle)),
  )
}

export function groupLettersByCorrespondent<T extends { at: number; date: string; from: string; to: string }>(
  letters: T[],
  party: "from" | "to",
) {
  const buckets = new Map<string, { key: string; label: string; letters: T[]; newest: number }>()
  for (const letter of letters) {
    const header = party === "to" ? letter.to : letter.from
    const key = correspondentAddress(header)
    const stamp = letterStamp(letter.at, letter.date)
    const current = buckets.get(key)
    if (current) {
      current.letters.push(letter)
      if (stamp >= current.newest) {
        current.newest = stamp
        current.label = correspondentLabel(header)
      }
    } else {
      buckets.set(key, { key, label: correspondentLabel(header), letters: [letter], newest: stamp })
    }
  }
  return [...buckets.values()]
    .sort((left, right) => right.newest - left.newest || left.key.localeCompare(right.key))
    .map((group) => ({
      key: group.key,
      label: group.label,
      letters: [...group.letters].sort(
        (left, right) => letterStamp(right.at, right.date) - letterStamp(left.at, left.date),
      ),
    }))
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
