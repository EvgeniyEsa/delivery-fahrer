import { nameLoginAllowed } from "@/lib/b2b-name-login"
import { addDays } from "@/lib/delivery-date"
import { mossDeliveryStillOpen } from "@/lib/moss-orders"
import { portalDeadlineHour } from "@/lib/portal-deadline"

export const ORDER_CHANGE_DEADLINE_HOUR = 17
export const LANDHAUS_SUBSCRIBER_ID = "957e1f2d-d8f7-43de-869b-d508ecdbd53f"
export const LANDHAUS_ORDER_DEADLINE_HOUR = 21
export const LANDHAUS_BAKERY_CUTOFF_HOUR = 18

export function orderDeadlineHour(subscriberId = "") {
  const own = portalDeadlineHour(subscriberId)
  if (own != null) return own
  if (nameLoginAllowed(subscriberId)) return 16
  return LANDHAUS_ORDER_DEADLINE_HOUR
}

export type ClientBakery = "Heidbüchel" | "Moss" | "Kockartz"

export type OrderQuantity = {
  name: string
  quantity: number
}

export type OrderVersion = {
  at: string | null
  lines: OrderQuantity[]
}

export function diffOrderLines(before: OrderQuantity[], after: OrderQuantity[]) {
  const earlier = new Map(before.map((line) => [line.name, line.quantity]))
  const later = new Map(after.map((line) => [line.name, line.quantity]))
  const names = [...new Set([...earlier.keys(), ...later.keys()])].sort((left, right) =>
    left.localeCompare(right, "de"),
  )
  return names.flatMap((name) => {
    const from = earlier.get(name) ?? 0
    const to = later.get(name) ?? 0
    if (from === to) return []
    return [{ name, from, to }]
  })
}

export function formatOrderClock(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

export function clientOrderStillOpen(
  bakery: ClientBakery,
  deliveryDay: string,
  now = new Date(),
  subscriberId = "",
) {
  if (bakery === "Moss") return mossDeliveryStillOpen(deliveryDay, now)
  const deadlineDay = addDays(deliveryDay, -1)
  const today = berlinDate(now)
  if (today < deadlineDay) return true
  if (today > deadlineDay) return false
  const limit = orderDeadlineHour(subscriberId)
  const { hour, minute } = berlinClock(now)
  return hour < limit || (hour === limit && minute === 0)
}

export function splitPrintedOrder<T extends OrderQuantity & { article?: string }>(
  deliveryDay: string,
  versions: Array<{ at: string | null; lines: T[] }>,
) {
  const printed = versions.filter((version) => version.at && !orderChangeIsLate(deliveryDay, version.at))
  const base = printed.at(-1)?.lines ?? []
  const latest = versions.at(-1)?.lines ?? []
  const baseQty = new Map(base.map((line) => [line.name, line.quantity]))
  const latestQty = new Map(latest.map((line) => [line.name, line.quantity]))
  const main = base.flatMap((line) => {
    const quantity = Math.min(line.quantity, latestQty.get(line.name) ?? 0)
    if (quantity <= 0) return []
    return [{ name: line.name, quantity, article: line.article ?? "" }]
  })
  const additions = latest.flatMap((line) => {
    const quantity = line.quantity - (baseQty.get(line.name) ?? 0)
    if (quantity <= 0) return []
    return [{ name: line.name, quantity, article: line.article ?? "" }]
  })
  return { main, additions }
}

export type LandhausSlipLine = {
  name: string
  quantity: number
  article: string
}

export function splitLandhausOrder<T extends OrderQuantity & { article?: string }>(
  deliveryDay: string,
  versions: Array<{ at: string | null; lines: T[] }>,
) {
  const usable = versions.filter((version) => version.lines.some((line) => line.quantity > 0))
  const buckets = {
    main: new Map<string, LandhausSlipLine>(),
    bakery: new Map<string, LandhausSlipLine>(),
    driver: new Map<string, LandhausSlipLine>(),
  }
  const first = usable[0]
  if (!first) return slipFrom(buckets)

  const firstForDriver = first.at != null && landhausChangeIsForDriver(deliveryDay, first.at)
  addLines(firstForDriver ? buckets.driver : buckets.main, first.lines)
  let current = quantitiesOf(first.lines)
  for (const version of usable.slice(1)) {
    const next = quantitiesOf(version.lines)
    const bucket = version.at != null && landhausChangeIsForDriver(deliveryDay, version.at) ? buckets.driver : buckets.bakery
    const names = new Set([...current.keys(), ...next.keys()])
    for (const name of names) {
      const delta = (next.get(name) ?? 0) - (current.get(name) ?? 0)
      const article = version.lines.find((line) => line.name === name)?.article ?? ""
      if (delta > 0) addQuantity(bucket, name, delta, article)
      else if (delta < 0) reduceQuantity(buckets, name, -delta)
    }
    current = next
  }
  return slipFrom(buckets)
}

export function combineOrderLines<T extends OrderQuantity & { article?: string }>(groups: T[][]) {
  const map = new Map<string, T>()
  for (const group of groups) {
    for (const line of group) {
      if (line.quantity <= 0) continue
      const existing = map.get(line.name)
      if (!existing) map.set(line.name, { ...line })
      else existing.quantity += line.quantity
    }
  }
  return [...map.values()]
}

function landhausChangeIsForDriver(deliveryDay: string, atIso: string) {
  const date = new Date(atIso)
  if (Number.isNaN(date.getTime())) return false
  const clock = berlinParts(date)
  const cutoffDay = addDays(deliveryDay, -1)
  if (clock.day > cutoffDay) return true
  if (clock.day < cutoffDay) return false
  return clock.hour >= LANDHAUS_BAKERY_CUTOFF_HOUR
}

function quantitiesOf(lines: OrderQuantity[]) {
  const quantities = new Map<string, number>()
  for (const line of lines) {
    if (line.quantity <= 0) continue
    quantities.set(line.name, (quantities.get(line.name) ?? 0) + line.quantity)
  }
  return quantities
}

function addLines(
  bucket: Map<string, LandhausSlipLine>,
  lines: Array<OrderQuantity & { article?: string }>,
) {
  for (const line of lines) addQuantity(bucket, line.name, line.quantity, line.article ?? "")
}

function addQuantity(bucket: Map<string, LandhausSlipLine>, name: string, quantity: number, article: string) {
  if (quantity <= 0) return
  const existing = bucket.get(name)
  if (existing) {
    existing.quantity += quantity
    if (!existing.article && article) existing.article = article
    return
  }
  bucket.set(name, { name, quantity, article })
}

function reduceQuantity(
  buckets: {
    main: Map<string, LandhausSlipLine>
    bakery: Map<string, LandhausSlipLine>
    driver: Map<string, LandhausSlipLine>
  },
  name: string,
  amount: number,
) {
  for (const bucket of [buckets.driver, buckets.bakery, buckets.main]) {
    const line = bucket.get(name)
    if (!line || amount <= 0) continue
    const used = Math.min(line.quantity, amount)
    line.quantity -= used
    amount -= used
    if (line.quantity <= 0) bucket.delete(name)
  }
}

function slipFrom(buckets: {
  main: Map<string, LandhausSlipLine>
  bakery: Map<string, LandhausSlipLine>
  driver: Map<string, LandhausSlipLine>
}) {
  return {
    main: [...buckets.main.values()],
    bakery: [...buckets.bakery.values()],
    driver: [...buckets.driver.values()],
  }
}

export function orderChangeIsLate(deliveryDay: string, atIso: string) {
  const date = new Date(atIso)
  if (Number.isNaN(date.getTime())) return false
  const clock = berlinParts(date)
  if (clock.day >= deliveryDay) return true
  if (clock.day !== addDays(deliveryDay, -1)) return false
  return clock.hour > ORDER_CHANGE_DEADLINE_HOUR || (clock.hour === ORDER_CHANGE_DEADLINE_HOUR && clock.minute > 0)
}

function berlinDate(now: Date) {
  return berlinParts(now).day
}

function berlinClock(now: Date) {
  const clock = berlinParts(now)
  return { hour: clock.hour, minute: clock.minute }
}

function berlinParts(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ""
  return {
    day: `${value("year")}-${value("month")}-${value("day")}`,
    hour: Number(value("hour")),
    minute: Number(value("minute")),
  }
}
