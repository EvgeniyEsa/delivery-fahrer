import { addDays } from "@/lib/delivery-date"

// Order day → how many days later the bread is delivered.
// Clients must send a Moss order before 11:45 on the deadline day.
// Moss does not process orders on Saturday. A weekend order is for the
// next delivery whose deadline is still ahead, usually the following Wednesday.
const ORDER_OFFSETS: Record<number, number[]> = {
  1: [2],
  2: [2],
  3: [2],
  4: [2, 3],
  5: [3, 4],
}

const LATEST_LEAD: Record<number, number> = {
  0: 3,
  1: 3,
  2: 4,
  3: 2,
  4: 2,
  5: 2,
  6: 2,
}

// Moss Christmas 2026. An order day covers these deliveries, and the usual
// weekday offset does not apply. An empty list means Moss takes no order that
// day: the normal offset would hit a closed day or a day already ordered.
const CHRISTMAS_BY_ORDER_DAY: Record<string, readonly string[]> = {
  "2026-12-15": ["2026-12-17", "2026-12-18"],
  "2026-12-16": ["2026-12-19", "2026-12-20"],
  "2026-12-17": ["2026-12-21", "2026-12-22"],
  "2026-12-18": ["2026-12-23", "2026-12-24"],
  "2026-12-21": ["2026-12-27", "2026-12-28"],
  "2026-12-22": ["2026-12-29", "2026-12-30"],
  "2026-12-23": ["2026-12-31"],
  "2026-12-24": [],
  "2026-12-25": [],
  "2026-12-28": ["2027-01-02", "2027-01-03"],
  "2026-12-29": ["2027-01-04"],
  "2026-12-30": ["2027-01-05"],
  "2026-12-31": [],
  "2027-01-01": [],
}

const CHRISTMAS_DEADLINE = new Map<string, string>(
  Object.entries(CHRISTMAS_BY_ORDER_DAY).flatMap(([orderDay, deliveries]) =>
    deliveries.map((delivery) => [delivery, orderDay] as const),
  ),
)

export function mossOrderDeadline(deliveryDay: string) {
  const christmas = CHRISTMAS_DEADLINE.get(deliveryDay)
  if (christmas) return christmas
  const weekday = isoWeekday(deliveryDay)
  if (weekday == null) return ""
  return addDays(deliveryDay, -(LATEST_LEAD[weekday] ?? 0))
}

export function mossCutoffOpen(now = new Date()) {
  const { hour, minute } = berlinClock(now)
  return hour < 11 || (hour === 11 && minute < 45)
}

export function mossDeliveryStillOpen(deliveryDay: string, now = new Date()) {
  const deadline = mossOrderDeadline(deliveryDay)
  if (!deadline) return false
  const today = berlinDate(now)
  if (today < deadline) return true
  if (today > deadline) return false
  return mossCutoffOpen(now)
}

export function mossDeliveriesOrderedOn(orderDay: string) {
  if (Object.prototype.hasOwnProperty.call(CHRISTMAS_BY_ORDER_DAY, orderDay)) {
    return [...CHRISTMAS_BY_ORDER_DAY[orderDay]]
  }
  const weekday = isoWeekday(orderDay)
  if (weekday == null) return []
  return (ORDER_OFFSETS[weekday] ?? []).map((offset) => addDays(orderDay, offset))
}

export function mossPortalOrderDayOpen(isoDay: string) {
  const weekday = isoWeekday(isoDay)
  return weekday != null && weekday !== 0 && weekday !== 6
}

export function mossNextDeliveryDay(now = new Date()) {
  const today = berlinDate(now)
  for (let offset = 0; offset <= 21; offset += 1) {
    const day = addDays(today, offset)
    if (mossDeliveryStillOpen(day, now)) return day
  }
  return ""
}

export function mossPortalAcceptsOrder(now = new Date()) {
  return mossPortalOrderDayOpen(berlinDate(now))
}

export function sundayOrderOpen(now = new Date()) {
  return mossCutoffOpen(now)
}

function isoWeekday(isoDate: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()
}

function berlinDate(now: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now)
}

function berlinClock(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0")
  return { hour: value("hour"), minute: value("minute") }
}
