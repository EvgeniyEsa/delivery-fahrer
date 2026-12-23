export const REMINDER_KINDS = [
  { id: "gift", title: "Подарок", mark: "подарок" },
  { id: "birthday", title: "День рождения", mark: "день рождения" },
  { id: "task", title: "Дело", mark: "дело" },
  { id: "other", title: "Другое", mark: "другое" },
] as const

export type ReminderKind = (typeof REMINDER_KINDS)[number]["id"]

export type CalendarEvent = {
  id: string
  title: string
  kind: ReminderKind
  eventDate: string
  note: string
  url: string
  done: string[]
}

export type CalendarBook = {
  events: CalendarEvent[]
}

export type CalendarReminder = {
  id: string
  eventId: string
  title: string
  kind: ReminderKind
  on: string
  eventDate: string
  lead: string
  mark: string
  note: string
  url: string
  done: boolean
}

export const LOONA_GIFT_ID = "gift-loona-2027-06-02"
export const LOONA_GIFT_URL =
  "https://www.zigbuy.de/ki-smarte-roboter/1127-loona-epp3-0-ki-smart-roboterhund-angetrieben-durch-gpt-4-sprachsteuerung-6975062110858.html"

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function emptyCalendar(): CalendarBook {
  return { events: [] }
}

export function shiftDays(iso: string, days: number) {
  const part = parts(iso)
  if (!part) return ""
  const date = new Date(Date.UTC(part.year, part.month - 1, part.day))
  date.setUTCDate(date.getUTCDate() + days)
  return formatUtc(date)
}

export function shiftMonths(iso: string, months: number) {
  const part = parts(iso)
  if (!part) return ""
  const shifted = new Date(Date.UTC(part.year, part.month - 1 + months, 1))
  const last = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate()
  shifted.setUTCDate(Math.min(part.day, last))
  return formatUtc(shifted)
}

export function giftLeadDates(eventDate: string) {
  return [
    { on: shiftMonths(eventDate, -1), lead: "month", mark: "за месяц" },
    { on: shiftDays(eventDate, -14), lead: "two-weeks", mark: "за две недели" },
    { on: shiftDays(eventDate, -2), lead: "two-days", mark: "за два дня" },
  ]
}

export function addCalendarEvent(
  book: CalendarBook,
  input: {
    id: string
    title: string
    kind: ReminderKind
    eventDate: string
    note: string
    url: string
  },
): CalendarBook {
  const event = cleanEvent({ ...input, done: [] })
  if (!event) return book
  const rest = book.events.filter((item) => item.id !== event.id)
  return { events: [...rest, event].sort((left, right) => left.eventDate.localeCompare(right.eventDate)) }
}

export function seedLoonaGift(book: CalendarBook) {
  if (book.events.some((event) => event.id === LOONA_GIFT_ID)) return book
  return addCalendarEvent(book, {
    id: LOONA_GIFT_ID,
    title: "Купить ребёнку Loona EPP3.0 на день рождения",
    kind: "gift",
    eventDate: "2027-06-02",
    note: "Loona EPP3.0 KI-Roboterhund, zigbuy.de, 459 €. Не день в день.",
    url: LOONA_GIFT_URL,
  })
}

export function updateCalendarEventDate(book: CalendarBook, eventId: string, eventDate: string): CalendarBook {
  const id = eventId.trim()
  const nextDate = eventDate.trim()
  if (!id || !DATE.test(nextDate) || !parts(nextDate)) return book
  if (!book.events.some((event) => event.id === id)) return book
  return {
    events: book.events
      .map((event) => (event.id === id ? { ...event, eventDate: nextDate, done: [] } : event))
      .sort((left, right) => left.eventDate.localeCompare(right.eventDate)),
  }
}

export function markReminderDone(book: CalendarBook, reminderId: string, done = true) {
  const split = reminderId.lastIndexOf(":")
  if (split < 1) return book
  const eventId = reminderId.slice(0, split)
  const lead = reminderId.slice(split + 1)
  return {
    events: book.events.map((event) => {
      if (event.id !== eventId) return event
      const next = new Set(event.done)
      if (done) next.add(lead)
      else next.delete(lead)
      return { ...event, done: [...next] }
    }),
  }
}

export function listReminders(book: CalendarBook): CalendarReminder[] {
  return book.events
    .flatMap((event) => leadsFor(event).map((lead) => reminderFrom(event, lead)))
    .sort((left, right) => left.on.localeCompare(right.on) || left.title.localeCompare(right.title, "ru"))
}

export function reminderDue(on: string, today: string, done: boolean) {
  return !done && DATE.test(on) && DATE.test(today) && on <= today
}

export function parseCalendar(value: unknown): CalendarBook {
  if (!value || typeof value !== "object") return emptyCalendar()
  const rows = (value as { events?: unknown }).events
  if (!Array.isArray(rows)) return emptyCalendar()
  const events = rows.flatMap((row) => {
    if (!row || typeof row !== "object") return []
    const item = row as Record<string, unknown>
    const kind = readKind(item.kind)
    if (!kind) return []
    const event = cleanEvent({
      id: typeof item.id === "string" ? item.id : "",
      title: typeof item.title === "string" ? item.title : "",
      kind,
      eventDate: typeof item.eventDate === "string" ? item.eventDate : "",
      note: typeof item.note === "string" ? item.note : "",
      url: typeof item.url === "string" ? item.url : "",
      done: Array.isArray(item.done) ? item.done.filter((lead): lead is string => typeof lead === "string") : [],
    })
    return event ? [event] : []
  })
  return { events }
}

export function monthCells(month: string, reminders: CalendarReminder[]) {
  const part = /^(\d{4})-(\d{2})$/.exec(month)
  if (!part) return []
  const year = Number(part[1])
  const monthIndex = Number(part[2]) - 1
  const first = new Date(Date.UTC(year, monthIndex, 1))
  const start = new Date(first)
  const weekday = (first.getUTCDay() + 6) % 7
  start.setUTCDate(1 - weekday)
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setUTCDate(start.getUTCDate() + index)
    const on = formatUtc(date)
    return {
      on,
      inMonth: date.getUTCMonth() === monthIndex,
      marks: reminders.filter((item) => item.on === on).map((item) => item.mark),
    }
  })
}

function leadsFor(event: CalendarEvent) {
  if (event.kind === "gift") return giftLeadDates(event.eventDate)
  return [{ on: event.eventDate, lead: "day", mark: kindMark(event.kind) }]
}

function reminderFrom(
  event: CalendarEvent,
  lead: { on: string; lead: string; mark: string },
): CalendarReminder {
  const mark = event.kind === "gift" ? `${kindMark(event.kind)} · ${lead.mark}` : lead.mark
  return {
    id: `${event.id}:${lead.lead}`,
    eventId: event.id,
    title: event.title,
    kind: event.kind,
    on: lead.on,
    eventDate: event.eventDate,
    lead: lead.lead,
    mark,
    note: event.note,
    url: event.url,
    done: event.done.includes(lead.lead),
  }
}

function kindMark(kind: ReminderKind) {
  return REMINDER_KINDS.find((item) => item.id === kind)?.mark ?? "другое"
}

function readKind(value: unknown): ReminderKind | "" {
  return REMINDER_KINDS.some((item) => item.id === value) ? (value as ReminderKind) : ""
}

function cleanEvent(input: CalendarEvent): CalendarEvent | null {
  const id = input.id.trim()
  const title = input.title.trim()
  const eventDate = input.eventDate.trim()
  if (!id || !title || !DATE.test(eventDate) || !readKind(input.kind)) return null
  return {
    id,
    title,
    kind: input.kind,
    eventDate,
    note: input.note.trim(),
    url: stripTracking(input.url.trim()),
    done: [...new Set(input.done.map((lead) => lead.trim()).filter(Boolean))],
  }
}

function stripTracking(url: string) {
  if (!url) return ""
  try {
    const parsed = new URL(url)
    parsed.search = ""
    parsed.hash = ""
    return parsed.toString()
  } catch {
    return url.split("?")[0] ?? url
  }
}

function parts(iso: string) {
  const match = DATE.exec(iso)
  if (!match?.[1] || !match[2] || !match[3]) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

function formatUtc(date: Date) {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}
