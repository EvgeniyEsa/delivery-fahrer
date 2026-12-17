import { connection } from "next/server"

import { arrivedAfterMainMail } from "@/lib/bakery-order-mail"
import { listB2bPortals } from "@/lib/b2b-portals"
import { addDays, todayInBerlin } from "@/lib/delivery-date"
import { listEveningOrderRecords, type EveningLine } from "@/lib/evening-orders"
import { formatOrderClock } from "@/lib/order-changes"
import { listSubscribers } from "@/lib/subscribers"

export type MainMailCoverAction = {
  eventId: string
  subscriberId: string
  day: string
  customerName: string
  dayLabel: string
  coveredAt: string | null
  coveredClock: string
  stale: boolean
}

export async function mainMailCoverActions(): Promise<MainMailCoverAction[]> {
  await connection()
  const today = todayInBerlin()
  const [records, subscribers, portals] = await Promise.all([
    listEveningOrderRecords(),
    listSubscribers(),
    listB2bPortals(),
  ])
  const portalIds = new Set(portals.map((portal) => portal.subscriberId))
  const anchors = subscribers.filter((subscriber) => portalIds.has(subscriber.id))
  const visible = new Set(
    subscribers
      .filter(
        (subscriber) =>
          portalIds.has(subscriber.id) || anchors.some((anchor) => sameClient(anchor, subscriber)),
      )
      .map((subscriber) => subscriber.id),
  )
  const names = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber.name.trim() || "B2B"]))
  const actions: MainMailCoverAction[] = []
  for (const [key, record] of records) {
    const split = key.indexOf("|")
    if (split <= 0) continue
    const subscriberId = key.slice(0, split)
    const day = key.slice(split + 1)
    if (!visible.has(subscriberId) || day <= today || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    const latest = [...record.versions].reverse().find((version) => version.at && version.lines.length > 0)
    if (!latest?.at) continue
    const cover = record.mainMailCover
    if (!cover && !arrivedAfterMainMail(latest.at, addDays(day, -1))) continue
    actions.push({
      eventId: `${key}|${latest.at}`,
      subscriberId,
      day,
      customerName: names.get(subscriberId) ?? "B2B",
      dayLabel: formatCoverDay(day),
      coveredAt: cover?.at ?? null,
      coveredClock: cover ? formatOrderClock(cover.at) : "",
      stale: cover ? linesGrew(cover.lines, latest.lines) : false,
    })
  }
  return actions.sort(
    (left, right) => left.day.localeCompare(right.day) || left.customerName.localeCompare(right.customerName, "ru"),
  )
}

function sameClient(left: { name: string; address: string }, right: { name: string; address: string }) {
  return (
    left.name.trim().toLocaleLowerCase("ru") === right.name.trim().toLocaleLowerCase("ru") &&
    left.address.trim().toLocaleLowerCase("ru") === right.address.trim().toLocaleLowerCase("ru")
  )
}

function linesGrew(covered: EveningLine[], current: EveningLine[]) {
  const quantities = new Map<string, number>()
  for (const line of covered) {
    const key = `${line.article}\t${line.name}`
    quantities.set(key, (quantities.get(key) ?? 0) + line.quantity)
  }
  return current.some((line) => line.quantity > (quantities.get(`${line.article}\t${line.name}`) ?? 0))
}

function formatCoverDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}
