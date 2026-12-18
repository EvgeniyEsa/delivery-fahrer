import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { deliveryDayClosed, readClosureStore, subscriberClosedOn } from "@/lib/bakery-closures"
import { describeProduct } from "@/lib/product-article"
import { deliveryDayLines, eveningOrderKey, listEveningOrders } from "@/lib/evening-orders"
import { addDays } from "@/lib/invoice-math"
import { listProducts } from "@/lib/products"
import { dayIsPaused } from "@/lib/subscription-pause"
import { listSubscribers } from "@/lib/subscribers"
import type { Subscriber, SubscriberProduct } from "@/lib/subscriber-types"

export type MonthOrderColumn = {
  key: string
  name: string
  article: string
}

export type MonthOrderDay = {
  subscriberId: string
  day: string
  address: string
  quantities: Record<string, number>
}

export type MonthOrderSubscriber = {
  id: string
  address: string
}

export type MonthOrderTable = {
  columns: MonthOrderColumn[]
  days: MonthOrderDay[]
  suggestions: string[]
  subscribers: MonthOrderSubscriber[]
}

function clientKey(name: string) {
  return name.trim().toLocaleLowerCase("ru")
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function columnKey(name: string, article: string) {
  const clean = article.trim()
  if (clean && clean !== "—") return `article:${clean}`
  return `name:${name.trim().toLocaleLowerCase("de-DE")}`
}

export async function readClientMonthOrders(
  clientKeyValue: string,
  from: string,
  to: string,
): Promise<{ ok: true; table: MonthOrderTable } | { ok: false; error: string }> {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) {
    return { ok: false, error: "Укажите период." }
  }
  const [subscribers, portals, eveningOrders, closures, catalog] = await Promise.all([
    listSubscribers(),
    listB2bPortals(),
    listEveningOrders(),
    readClosureStore(),
    listProducts(),
  ])
  const named = subscribers.filter(
    (subscriber) => clientKey(subscriber.name) === clientKeyValue && !subscriber.archivedAt,
  )
  if (named.length === 0) return { ok: false, error: "Клиент не найден." }

  const portalBakery = new Map(portals.map((portal) => [portal.subscriberId, portal.bakery]))
  const hotelIds = kockartzHotelIds(portals)
  const portalName = new Map<string, string>()
  for (const portal of portals) {
    const owner = subscribers.find((item) => item.id === portal.subscriberId)
    if (owner) portalName.set(clientKey(owner.name), portal.bakery)
  }

  function splitMossDelivery(card: Subscriber) {
    if (portalName.get(clientKey(card.name)) !== "Moss") return false
    const addresses = new Set(
      subscribers
        .filter((item) => !item.archivedAt && clientKey(item.name) === clientKey(card.name))
        .map((item) => item.address.trim().toLocaleLowerCase("ru")),
    )
    return addresses.size > 1
  }

  const columns = new Map<string, MonthOrderColumn>()
  const days: MonthOrderDay[] = []
  const cards = named.map((card) => ({ id: card.id, address: card.address.trim() }))

  function remember(line: SubscriberProduct) {
    const described = describeProduct(line)
    const name = described.name || line.name.trim()
    const article = described.article || line.article || ""
    const key = columnKey(name, article)
    if (!columns.has(key)) columns.set(key, { key, name, article })
    return key
  }

  function pushDay(card: Subscriber, date: string, lines: SubscriberProduct[], keepEmpty = false) {
    const quantities: Record<string, number> = {}
    for (const line of lines) {
      if (line.quantity <= 0) continue
      const key = remember(line)
      quantities[key] = (quantities[key] ?? 0) + line.quantity
    }
    if (Object.keys(quantities).length === 0 && !keepEmpty) return
    days.push({
      subscriberId: card.id,
      day: date,
      address: card.address.trim(),
      quantities,
    })
  }

  for (const card of named) {
    if (hotelIds.has(card.id)) {
      for (let date = from; date <= to; date = addDays(date, 1)) {
        const lines = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
        if (lines.length === 0 || deliveryDayClosed(lines, date, closures) || dayIsPaused(card.pauses, date)) continue
        pushDay(card, date, lines)
      }
      continue
    }

    const scheduled = card.deliveryDates.filter(
      (date) => date >= from && date <= to && !subscriberClosedOn(card, date, closures) && !dayIsPaused(card.pauses, date),
    )
    const standing = new Set(scheduled)
    for (const date of scheduled) {
      const saved = eveningOrders.get(eveningOrderKey(card.id, date))
      const evening = deliveryDayLines(saved, card.products)
      if (saved && saved.length > 0 && deliveryDayClosed(saved, date, closures)) continue
      pushDay(card, date, evening, saved !== undefined && saved.length === 0)
    }
    if (!splitMossDelivery(card) && portalBakery.get(card.id) !== "Moss") continue
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (standing.has(date) || dayIsPaused(card.pauses, date)) continue
      const lines = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
      if (lines.length === 0 || deliveryDayClosed(lines, date, closures)) continue
      pushDay(card, date, lines)
    }
  }

  days.sort(
    (left, right) =>
      left.day.localeCompare(right.day) ||
      left.address.localeCompare(right.address, "de") ||
      left.subscriberId.localeCompare(right.subscriberId),
  )
  if (columns.size === 0) {
    for (const card of named) {
      for (const product of card.products) remember(product)
    }
  }
  const suggestions = [...new Set(catalog.map((product) => product.name.trim()).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right, "de"),
  )
  return { ok: true, table: { columns: [...columns.values()], days, suggestions, subscribers: cards } }
}
