import { lieferscheinMark, lieferscheinNumber, listB2bPortals } from "@/lib/b2b-portals"
import { formatDeliveryDay, todayInBerlin } from "@/lib/delivery-date"
import { currentEveningLines, listEveningOrderRecords } from "@/lib/evening-orders"
import {
  diffOrderLines,
  formatOrderClock,
  LANDHAUS_SUBSCRIBER_ID,
  orderChangeIsLate,
  splitLandhausOrder,
} from "@/lib/order-changes"
import { postSlackText } from "@/lib/slack"
import { listSubscribers } from "@/lib/subscribers"

type NoticeLine = { name: string; quantity: number }

export type B2bOrderNotice = {
  customerName: string
  deliveryDay: string
  mark?: string
  at: string
  before: NoticeLine[]
  after: NoticeLine[]
  first: boolean
}

export function b2bOrderNoticeText(input: B2bOrderNotice) {
  const number = lieferscheinNumber(input.deliveryDay, input.mark ?? "")
  const changes = diffOrderLines(input.before, input.after)
  const rows =
    input.first || changes.length === 0
      ? input.after.map((line) => `${line.name} × ${line.quantity}`)
      : changes.map((row) => `${row.name}: ${row.from} → ${row.to}`)
  const pieces = input.after.reduce((sum, line) => sum + line.quantity, 0)
  return [
    `${input.first ? "B2B заказ вовремя" : "B2B правка вовремя"}: ${input.customerName}`,
    `Доставка ${formatNoticeDay(input.deliveryDay)}${number == null ? "" : `, Lieferschein ${number}`}`,
    `Время ${formatOrderClock(input.at)}, ${pieces} шт.`,
    ...rows,
  ].join("\n")
}

export async function notifyOnTimeB2bOrder(input: B2bOrderNotice) {
  await postSlack(b2bOrderNoticeText(input))
}

export type B2bOrderEvent = {
  id: string
  customerName: string
  deliveryDay: string
  at: string
  clock: string
  dayLabel: string
  slip: string | null
  late: boolean
  first: boolean
  rows: string[]
  pieces: number
}

export async function recentB2bOrders(limit = 15): Promise<B2bOrderEvent[]> {
  const [portals, subscribers, orders] = await Promise.all([
    listB2bPortals(),
    listSubscribers(),
    listEveningOrderRecords(),
  ])
  const anchors = subscribers.filter((subscriber) =>
    portals.some((portal) => portal.subscriberId === subscriber.id),
  )
  const cards = subscribers.filter(
    (subscriber) =>
      portals.some((portal) => portal.subscriberId === subscriber.id) ||
      anchors.some((anchor) => sameClient(anchor, subscriber)),
  )
  const names = new Map(cards.map((card) => [card.id, clientName(card, anchors)]))
  for (const portal of portals) {
    if (!names.has(portal.subscriberId)) names.set(portal.subscriberId, "B2B")
  }

  const events: B2bOrderEvent[] = []
  for (const [key, record] of orders) {
    const split = key.indexOf("|")
    if (split <= 0) continue
    const subscriberId = key.slice(0, split)
    const deliveryDay = key.slice(split + 1)
    const card = cards.find((item) => item.id === subscriberId)
    const anchor = card
      ? anchors.find((item) => item.id === card.id || sameClient(item, card))
      : undefined
    if (!names.has(subscriberId) || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDay)) continue
    record.versions.forEach((version, index) => {
      if (!version.at || version.lines.length === 0) return
      const before = record.versions[index - 1]?.lines ?? []
      const first = index === 0
      const late =
        orderChangeIsLate(deliveryDay, version.at) &&
        (!first || subscriberId === LANDHAUS_SUBSCRIBER_ID)
      const changes = diffOrderLines(before, version.lines)
      const rows =
        first || changes.length === 0
          ? version.lines.map((line) => `${line.name} × ${line.quantity}`)
          : changes.map((row) => `${row.name}: ${row.from} → ${row.to}`)
      events.push({
        id: `${key}|${version.at}`,
        customerName: names.get(subscriberId) ?? "B2B",
        deliveryDay,
        at: version.at,
        clock: formatOrderClock(version.at),
        dayLabel: formatNoticeDay(deliveryDay),
        slip: lieferscheinNumber(deliveryDay, lieferscheinMark(anchor?.id ?? subscriberId)),
        late,
        first,
        rows,
        pieces: version.lines.reduce((sum, line) => sum + line.quantity, 0),
      })
    })
  }
  return events.sort((left, right) => right.at.localeCompare(left.at)).slice(0, limit)
}

export type OfficeLieferschein = {
  id: string
  eventIds: string[]
  customerName: string
  address: string
  day: string
  dayLabel: string
  slip: string | null
  clock: string
  main: NoticeLine[]
  bakery: NoticeLine[]
  driver: NoticeLine[]
}

export async function officeLieferscheine(): Promise<OfficeLieferschein[]> {
  const today = todayInBerlin()
  const [portals, subscribers, orders] = await Promise.all([
    listB2bPortals(),
    listSubscribers(),
    listEveningOrderRecords(),
  ])
  const anchors = subscribers.filter((subscriber) =>
    portals.some((portal) => portal.subscriberId === subscriber.id),
  )
  const cards = subscribers.filter(
    (subscriber) =>
      portals.some((portal) => portal.subscriberId === subscriber.id) ||
      anchors.some((anchor) => sameClient(anchor, subscriber)),
  )
  const names = new Map(cards.map((card) => [card.id, clientName(card, anchors)]))
  const slips: OfficeLieferschein[] = []
  for (const [key, record] of orders) {
    const splitAt = key.indexOf("|")
    if (splitAt <= 0) continue
    const subscriberId = key.slice(0, splitAt)
    const day = key.slice(splitAt + 1)
    if (!names.has(subscriberId) || day < today || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    const versions = record.versions.filter((version) => version.at && version.lines.length > 0)
    const latest = versions.at(-1)
    if (!latest?.at) continue
    const card = cards.find((item) => item.id === subscriberId)
    const anchor = card ? anchors.find((item) => item.id === card.id || sameClient(item, card)) : undefined
    const markId = anchor?.id ?? subscriberId
    const landhaus = markId === LANDHAUS_SUBSCRIBER_ID || subscriberId === LANDHAUS_SUBSCRIBER_ID
    const split = landhaus
      ? splitLandhausOrder(day, record.versions)
      : {
          main: currentEveningLines(record).map((line) => ({ name: line.name, quantity: line.quantity })),
          bakery: [],
          driver: [],
        }
    slips.push({
      id: key,
      eventIds: versions.map((version) => `${key}|${version.at}`),
      customerName: names.get(subscriberId) ?? "B2B",
      address: card?.address ?? "",
      day,
      dayLabel: formatDeliveryDay(day),
      slip: lieferscheinNumber(day, lieferscheinMark(markId)),
      clock: formatOrderClock(latest.at),
      main: split.main,
      bakery: split.bakery,
      driver: split.driver,
    })
  }
  return slips.sort(
    (left, right) =>
      left.day.localeCompare(right.day) || left.customerName.localeCompare(right.customerName, "ru"),
  )
}

function clientName(
  card: { id: string; name: string; address: string },
  anchors: { id: string; name: string; address: string }[],
) {
  return anchors.find((anchor) => anchor.id === card.id || sameClient(anchor, card))?.name.trim() || card.name.trim() || "B2B"
}

function sameClient(left: { name: string; address: string }, right: { name: string; address: string }) {
  return (
    left.name.trim().toLocaleLowerCase("ru") === right.name.trim().toLocaleLowerCase("ru") &&
    left.address.trim().toLocaleLowerCase("ru") === right.address.trim().toLocaleLowerCase("ru")
  )
}

function formatNoticeDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}

async function postSlack(text: string) {
  try {
    await postSlackText(text)
  } catch {
    // The order is already saved. A missed Slack message stays on the office list.
  }
}
