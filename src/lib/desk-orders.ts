import {
  formatPortalDay,
  portalOrderBounds,
  tomorrowInBerlin,
} from "@/lib/b2b-portals"
import { currentEveningLines, eveningOrderKey, listEveningOrderRecords } from "@/lib/evening-orders"
import { dayIsPaused } from "@/lib/subscription-pause"
import { listSubscribers } from "@/lib/subscribers"
import type { Subscriber } from "@/lib/subscriber-types"

export type DeskCustomer = {
  id: string
  name: string
  address: string
  pieces: number
}

export function deskDay(requested: string | undefined) {
  const { min, max } = portalOrderBounds()
  if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested >= min && requested <= max) return requested
  const tomorrow = tomorrowInBerlin()
  if (tomorrow >= min && tomorrow <= max) return tomorrow
  return min
}

export function deskDayLabel(day: string) {
  return formatPortalDay(day)
}

export async function deskBoard(day: string) {
  const subscribers = (await listSubscribers()).filter((item) => !item.archivedAt && item.name.trim())
  const orders = await listEveningOrderRecords()
  const { min, max } = portalOrderBounds()
  const ordered = new Set<string>()
  for (const subscriber of subscribers) {
    for (const date of subscriber.deliveryDates) {
      if (date >= min && date <= max && !dayIsPaused(subscriber.pauses, date)) ordered.add(date)
    }
  }
  for (const [key, record] of orders) {
    const date = key.slice(key.lastIndexOf("|") + 1)
    if (date >= min && date <= max && currentEveningLines(record).length > 0) ordered.add(date)
  }
  const groups = new Map<string, Subscriber[]>()
  for (const subscriber of subscribers) {
    const key = `${subscriber.name.trim().toLocaleLowerCase("ru")}\0${subscriber.address.trim().toLocaleLowerCase("ru")}`
    groups.set(key, [...(groups.get(key) ?? []), subscriber])
  }
  const customers = [...groups.values()]
    .map((cards) => customerRow(cards, day, orders))
    .filter((row) => row.id)
    .sort((left, right) => left.name.localeCompare(right.name, "de") || left.address.localeCompare(right.address, "de"))
  return { customers, ordered: [...ordered] }
}

function customerRow(
  cards: Subscriber[],
  day: string,
  orders: Awaited<ReturnType<typeof listEveningOrderRecords>>,
): DeskCustomer {
  const sorted = cards
    .slice()
    .sort((left, right) => (left.createdAt ?? "").localeCompare(right.createdAt ?? "") || left.id.localeCompare(right.id))
  const standing = sorted.filter((card) => card.deliveryDates.includes(day) && !dayIsPaused(card.pauses, day))
  const changed = sorted.filter(
    (card) => currentEveningLines(orders.get(eveningOrderKey(card.id, day))).length > 0 && !dayIsPaused(card.pauses, day),
  )
  const owner = standing.find((card) => changed.includes(card)) ?? changed[0] ?? standing[0] ?? sorted[0]
  if (!owner) return { id: "", name: "", address: "", pieces: 0 }
  const evening = currentEveningLines(orders.get(eveningOrderKey(owner.id, day)))
  const lines =
    evening.length > 0
      ? evening
      : owner.deliveryDates.includes(day) && !dayIsPaused(owner.pauses, day)
        ? owner.products
        : []
  const pieces = lines.reduce((sum, line) => sum + (line.quantity > 0 ? line.quantity : 0), 0)
  return { id: owner.id, name: owner.name, address: owner.address, pieces }
}
