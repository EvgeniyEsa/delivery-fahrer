import { addDays, formatDeliveryDay, todayInBerlin } from "@/lib/delivery-date"
import {
  driverItemParts,
  readAllDriverCorrections,
  type DriverCorrection,
} from "@/lib/driver-corrections"
import { currentEveningLines, eveningOrderKey, listEveningOrderRecords, type EveningOrderRecord } from "@/lib/evening-orders"
import { formatOrderClock, LANDHAUS_SUBSCRIBER_ID, splitPrintedOrder } from "@/lib/order-changes"
import { listOrdersByIds } from "@/lib/orders"
import { postSlackText } from "@/lib/slack"
import { listSubscribers } from "@/lib/subscribers"

const STOP_ID = /^sub:([^:]+):(\d{4}-\d{2}-\d{2})$/

export type DriverCorrectionNotice = {
  id: string
  customerName: string
  dayLabel: string
  clock: string
  rows: string[]
}

type NoticeLine = { name: string; quantity: number; side: "main" | "add" }

export function driverCorrectionText(input: {
  customerName: string
  dayLabel: string
  clock: string
  rows: string[]
  reverted: boolean
}) {
  return [
    `${input.reverted ? "Водитель снял правку" : "Водитель изменил заказ"}: ${input.customerName}`,
    `Доставка ${input.dayLabel}${input.clock ? `, ${input.clock}` : ""}`,
    ...input.rows,
  ]
    .filter(Boolean)
    .join("\n")
}

export function correctionRow(
  originalName: string,
  from: number | null,
  next: { quantity: number; name: string } | null,
) {
  if (!next) return `${originalName}: правка снята`
  const renamed = next.name !== "" && next.name !== originalName
  const label = renamed ? `${originalName} → ${next.name}` : originalName
  if (from == null || from === next.quantity) return `${label} × ${next.quantity}`
  return `${label}: ${from} → ${next.quantity}`
}

export async function notifyDriverCorrection(input: {
  day: string
  stopId: string
  itemKey: string
  next: { quantity: number; name: string } | null
}) {
  const parts = driverItemParts(input.itemKey)
  if (!parts) return
  const context = await noticeContext()
  const from = originalQuantity(context, input.stopId, input.day, parts)
  const row = correctionRow(parts.name, from, input.next)
  const text = driverCorrectionText({
    customerName: await customerName(context, input.stopId),
    dayLabel: formatDeliveryDay(input.day),
    clock: formatOrderClock(new Date().toISOString()),
    rows: [row],
    reverted: input.next == null,
  })
  try {
    await postSlackText(text)
  } catch {
    // The correction is already saved. The office card still lists it.
  }
}

export async function recentDriverCorrections(): Promise<DriverCorrectionNotice[]> {
  const store = await readAllDriverCorrections()
  const today = todayInBerlin()
  const earliest = addDays(today, -1)
  const days = Object.keys(store)
    .filter((day) => day >= earliest)
    .sort((left, right) => right.localeCompare(left))
  if (days.length === 0) return []

  const context = await noticeContext()
  const notices: DriverCorrectionNotice[] = []
  for (const day of days) {
    const stops = store[day] ?? {}
    for (const [stopId, items] of Object.entries(stops)) {
      const rows: string[] = []
      let latest = ""
      for (const [itemKey, correction] of Object.entries(items)) {
        const parts = driverItemParts(itemKey)
        if (!parts) continue
        rows.push(correctionRow(parts.name, originalQuantity(context, stopId, day, parts), correction))
        if (correction.at && correction.at > latest) latest = correction.at
      }
      if (rows.length === 0) continue
      notices.push({
        id: `${day}|${stopId}`,
        customerName: await customerName(context, stopId),
        dayLabel: formatDeliveryDay(day),
        clock: latest ? formatOrderClock(latest) : "",
        rows,
      })
    }
  }
  return notices
}

type NoticeContext = {
  names: Map<string, string>
  lines: Map<string, NoticeLine[]>
  orders: Map<string, string>
}

async function noticeContext(): Promise<NoticeContext> {
  const [subscribers, evening] = await Promise.all([listSubscribers(), listEveningOrderRecords()])
  const names = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber.name.trim() || "Клиент"]))
  const lines = new Map<string, NoticeLine[]>()
  for (const subscriber of subscribers) {
    for (const day of subscriber.deliveryDates) {
      const key = `${subscriber.id}|${day}`
      if (lines.has(key)) continue
      lines.set(key, linesFor(subscriber.id, day, evening.get(eveningOrderKey(subscriber.id, day)), subscriber.products))
    }
  }
  for (const [key, record] of evening) {
    const split = key.lastIndexOf("|")
    if (split <= 0) continue
    const subscriberId = key.slice(0, split)
    const day = key.slice(split + 1)
    lines.set(`${subscriberId}|${day}`, linesFor(subscriberId, day, record, []))
  }
  return { names, lines, orders: new Map() }
}

function linesFor(
  subscriberId: string,
  day: string,
  record: EveningOrderRecord | undefined,
  products: Array<{ name: string; quantity: number }>,
): NoticeLine[] {
  const versions = record?.versions ?? []
  if (subscriberId === LANDHAUS_SUBSCRIBER_ID && versions.some((version) => version.at)) {
    const split = splitPrintedOrder(day, versions)
    return [
      ...split.main.map((line) => ({ name: line.name, quantity: line.quantity, side: "main" as const })),
      ...split.additions.map((line) => ({ name: line.name, quantity: line.quantity, side: "add" as const })),
    ]
  }
  const source = record ? currentEveningLines(record) : products
  return source.map((line) => ({ name: line.name, quantity: line.quantity, side: "main" as const }))
}

function originalQuantity(
  context: NoticeContext,
  stopId: string,
  day: string,
  parts: { side: "main" | "add"; name: string },
) {
  const match = STOP_ID.exec(stopId)
  if (!match?.[1]) return null
  const lines = context.lines.get(`${match[1]}|${day}`) ?? []
  return lines.find((line) => line.side === parts.side && line.name === parts.name)?.quantity ?? null
}

async function customerName(context: NoticeContext, stopId: string) {
  const match = STOP_ID.exec(stopId)
  if (match?.[1]) return context.names.get(match[1]) || "Клиент"
  const known = context.orders.get(stopId)
  if (known) return known
  try {
    const order = (await listOrdersByIds([stopId]))[0]
    const name = order?.customer?.trim() || "Заказ"
    context.orders.set(stopId, name)
    return name
  } catch {
    return "Заказ"
  }
}

export function sameDriverCorrection(
  left: DriverCorrection | null,
  right: { quantity: number; name: string } | null,
) {
  if (!left && !right) return true
  if (!left || !right) return false
  return left.quantity === right.quantity && left.name === right.name
}
