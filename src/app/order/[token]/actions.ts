"use server"

import { revalidatePath } from "next/cache"

import { portalAddressOrders, portalByToken, portalDayOrder, portalNote, portalSavedQuantities, portalSavedSlices, portalSubscriber, chosenPortalOrderDay, lieferscheinMark, catalogRolls, bakeryAcceptsOrder, bakeryClosedText, type PortalNoteLine, type PortalProduct } from "@/lib/b2b-portals"
import { aboSubscriberId } from "@/lib/abo-cabinet"
import { ORDER_BAKERIES, lineBakery, lineMatchesRoll, linesMatch, orderedBreadName } from "@/lib/delivery-bakeries"
import type { EveningLine } from "@/lib/evening-orders"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { saveSubscriberPauses } from "@/lib/subscribers"
import { addPause, dayIsPaused, pauseWindow, removePause, validPauseRange } from "@/lib/subscription-pause"
import { todayInBerlin } from "@/lib/delivery-date"
import { saveEveningOrder } from "@/lib/evening-orders"
import { tourProgress, tourProgressText } from "@/lib/tour-progress"
import { notifyOnTimeB2bOrder } from "@/lib/b2b-order-notice"
import { notifyLateHotelChange } from "@/lib/hotel-change-notice"
import {
  diffOrderLines,
  orderChangeIsLate,
  LANDHAUS_SUBSCRIBER_ID,
  type OrderVersion,
} from "@/lib/order-changes"

export async function readTourProgress(token: string, day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day !== todayInBerlin()) return ""
  const portal = await portalByToken(token.trim())
  if (portal && (await portalSessionMatches(portal.subscriberId))) {
    const addresses = await portalAddressOrders(portal.subscriberId, day)
    const ids = addresses.length > 0 ? addresses.map((stop) => stop.subscriberId) : [portal.subscriberId]
    return tourProgressText(await tourProgress(ids, day))
  }
  const subscriberId = aboSubscriberId(token)
  if (!subscriberId || !(await portalSessionMatches(subscriberId))) return ""
  return tourProgressText(await tourProgress([subscriberId], day))
}

export type PortalOrderState =
  | {
      ok: true
      pieces: number
      lines: PortalNoteLine[]
      versions: OrderVersion[]
      changed: boolean
      savedDays?: string[]
      addresses?: { subscriberId: string; address: string; pieces: number; saved: Record<string, number>; sliced: Record<string, boolean>; versions: OrderVersion[] }[]
    }
  | { ok: false; error: string }
  | null

export async function submitB2bOrder(
  _previous: PortalOrderState,
  formData: FormData,
): Promise<PortalOrderState> {
  const token = String(formData.get("token") ?? "").trim()
  const portal = await portalByToken(token)
  if (!portal) return { ok: false, error: "Dieser Bestelllink ist ungültig." }

  const rolls = await catalogRolls(portal.subscriberId)
  if (formData.getAll("stop").length > 0) {
    return saveAddressOrders(formData, token, portal, rolls)
  }
  const lines = []
  for (const roll of rolls) {
    const raw = String(formData.get(`qty-${roll.id}`) ?? "").trim()
    if (!raw) continue
    const quantity = Number(raw)
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) {
      return { ok: false, error: "Bitte ganze Mengen von 0 bis 999 eintragen." }
    }
    if (quantity === 0) continue
    lines.push(rollLine(roll, quantity, formData.get(`slice-${roll.id}`) === "1"))
  }

  if (lines.length === 0) {
    return { ok: false, error: "Bitte mindestens eine Menge eintragen." }
  }

  const day = await chosenPortalOrderDay(String(formData.get("day") ?? ""), portal.bakery)
  if (String(formData.get("day") ?? "") !== day) {
    return { ok: false, error: "Dieses Datum kann nicht bestellt werden." }
  }
  const subscriberForPause = await portalSubscriber(portal.subscriberId)
  if (subscriberForPause && dayIsPaused(subscriberForPause.pauses, day)) {
    return { ok: false, error: "Das Abo ist an diesem Tag pausiert." }
  }
  const target = await portalDayOrder(portal.subscriberId, day)
  const accepted = await keepBakeryLines(lines, target.lines, day, portal.subscriberId, rolls)
  if (!accepted.ok) return accepted
  const orderLines = accepted.lines
  const previous = target.versions
  const saved = await saveEveningOrder(target.subscriberId, day, orderLines)
  if (!saved.ok) return { ok: false, error: "Die Bestellung konnte nicht gespeichert werden." }

  const versions: OrderVersion[] = saved.record.versions.map((version) => ({
    at: version.at,
    lines: version.lines.map(({ name, quantity }) => ({ name, quantity })),
  }))
  const latest = versions.at(-1)
  const at = latest?.at
  const landhaus = portal.subscriberId === LANDHAUS_SUBSCRIBER_ID
  if (saved.changed && at && latest) {
    const subscriber = await portalSubscriber(portal.subscriberId)
    const baseline = previous.at(-1)?.lines ?? target.lines
    const first = previous.length === 0 && (target.lines.length === 0 || diffOrderLines(baseline, latest.lines).length === 0)
    const notice = {
      customerName: subscriber?.name ?? "B2B",
      deliveryDay: day,
      mark: lieferscheinMark(portal.subscriberId),
      at,
      before: baseline,
      after: latest.lines,
      first,
    }
    if (orderChangeIsLate(day, at) && (previous.length > 0 || landhaus)) {
      await notifyLateHotelChange(notice)
    } else {
      await notifyOnTimeB2bOrder(notice)
    }
  }

  revalidatePath("/driver")
  revalidatePath("/routes")
  revalidatePath("/subscriptions")
  revalidatePath("/orders")
  revalidatePath("/dashboard")
  revalidatePath(`/order/${token}`)
  revalidatePath(`/order/${token}/lieferscheine`)
  return {
    ok: true,
    pieces: orderLines.reduce((sum, line) => sum + line.quantity, 0),
    lines: portalNote(rolls, orderLines),
    versions,
    changed: saved.changed,
  }
}

async function saveAddressOrders(
  formData: FormData,
  token: string,
  portal: NonNullable<Awaited<ReturnType<typeof portalByToken>>>,
  rolls: PortalProduct[],
): Promise<PortalOrderState> {
  const day = await chosenPortalOrderDay(String(formData.get("day") ?? ""), portal.bakery)
  if (String(formData.get("day") ?? "") !== day) {
    return { ok: false, error: "Dieses Datum kann nicht bestellt werden." }
  }
  const subscriberForPause = await portalSubscriber(portal.subscriberId)
  if (subscriberForPause && dayIsPaused(subscriberForPause.pauses, day)) {
    return { ok: false, error: "Das Abo ist an diesem Tag pausiert." }
  }

  const stops = await portalAddressOrders(portal.subscriberId, day)
  const allowed = new Map(stops.map((stop) => [stop.subscriberId, stop]))
  const requested = [...new Set(formData.getAll("stop").map((value) => String(value).trim()).filter(Boolean))]
  if (requested.length === 0 || requested.some((id) => !allowed.has(id))) {
    return { ok: false, error: "Dieser Bestelllink ist ungültig." }
  }

  const parsed = []
  for (const subscriberId of requested) {
    const lines = []
    for (const roll of rolls) {
      const raw = String(formData.get(`qty-${subscriberId}-${roll.id}`) ?? "").trim()
      if (!raw) continue
      const quantity = Number(raw)
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) {
        return { ok: false, error: "Bitte ganze Mengen von 0 bis 999 eintragen." }
      }
      if (quantity === 0) continue
      lines.push(rollLine(roll, quantity, formData.get(`slice-${subscriberId}-${roll.id}`) === "1"))
    }
    if (lines.length === 0) {
      return { ok: false, error: "Bitte mindestens eine Menge für diese Adresse eintragen." }
    }
    parsed.push({ subscriberId, lines })
  }

  const subscriber = await portalSubscriber(portal.subscriberId)
  const addresses = []
  let changed = false
  let pieces = 0
  for (const order of parsed) {
    const stop = allowed.get(order.subscriberId)
    if (!stop) return { ok: false, error: "Dieser Bestelllink ist ungültig." }
    const previous = stop.versions
    const accepted = await keepBakeryLines(order.lines, stop.lines, day, order.subscriberId, rolls)
    if (!accepted.ok) return accepted
    const saved = await saveEveningOrder(order.subscriberId, day, accepted.lines)
    if (!saved.ok) return { ok: false, error: "Die Bestellung konnte nicht gespeichert werden." }
    const versions: OrderVersion[] = saved.record.versions.map((version) => ({
      at: version.at,
      lines: version.lines.map(({ name, quantity }) => ({ name, quantity })),
    }))
    const latest = versions.at(-1)
    if (saved.changed && latest?.at) {
      changed = true
      const notice = {
        customerName: `${subscriber?.name ?? "B2B"}, ${stop.address}`,
        deliveryDay: day,
        mark: lieferscheinMark(order.subscriberId),
        at: latest.at,
        before: previous.at(-1)?.lines ?? stop.lines.map(({ name, quantity }) => ({ name, quantity })),
        after: latest.lines,
        first: previous.length === 0,
      }
      if (orderChangeIsLate(day, latest.at) && previous.length > 0) {
        await notifyLateHotelChange(notice)
      } else {
        await notifyOnTimeB2bOrder(notice)
      }
    }
    pieces += accepted.lines.reduce((sum, line) => sum + line.quantity, 0)
    addresses.push({
      subscriberId: order.subscriberId,
      address: stop.address,
      pieces: accepted.lines.reduce((sum, line) => sum + line.quantity, 0),
      saved: portalSavedQuantities(rolls, accepted.lines),
      sliced: portalSavedSlices(rolls, accepted.lines),
      versions,
    })
  }

  revalidatePath("/driver")
  revalidatePath("/routes")
  revalidatePath("/subscriptions")
  revalidatePath("/orders")
  revalidatePath("/dashboard")
  revalidatePath(`/order/${token}`)
  revalidatePath(`/order/${token}/lieferscheine`)
  return {
    ok: true,
    pieces,
    lines: [],
    versions: [],
    changed,
    addresses,
  }
}

export async function savePortalPause(token: string, from: string, to: string) {
  return changePortalPause(token, from, to, "add")
}

export async function removePortalPause(token: string, from: string, to: string) {
  return changePortalPause(token, from, to, "remove")
}

async function changePortalPause(token: string, from: string, to: string, mode: "add" | "remove") {
  const portal = await portalByToken(token.trim())
  const subscriberId = portal?.subscriberId || aboSubscriberId(token)
  if (!subscriberId || !(await portalSessionMatches(subscriberId))) {
    return { ok: false as const, error: "Dieser Bestelllink ist ungültig." }
  }
  const window = pauseWindow()
  if (mode === "add" && !validPauseRange(from, to, window.min, window.max)) {
    return { ok: false as const, error: "Bitte einen Zeitraum von heute bis in einem Jahr wählen." }
  }
  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber) return { ok: false as const, error: "Dieser Bestelllink ist ungültig." }
  const pauses =
    mode === "add"
      ? addPause(subscriber.pauses, from, to, { savedBy: "client", savedName: subscriber.name.trim() })
      : removePause(subscriber.pauses, from, to)
  const saved = await saveSubscriberPauses(subscriberId, pauses)
  if (!saved.ok) return { ok: false as const, error: "Die Pause konnte nicht gespeichert werden." }
  revalidatePath("/driver")
  revalidatePath("/routes")
  revalidatePath("/subscriptions")
  revalidatePath("/invoices")
  revalidatePath(`/order/${token}`)
  revalidatePath(`/order/${token}/lieferscheine`)
  revalidatePath(`/abo/${token}`)
  return { ok: true as const }
}

export async function keepBakeryLines(
  submitted: EveningLine[],
  previous: EveningLine[],
  day: string,
  subscriberId: string,
  rolls: PortalProduct[],
) {
  const rollOf = (line: EveningLine) =>
    rolls.find(
      (roll) =>
        lineMatchesRoll(line.name, roll.name) && (roll.sku === line.article || !line.article.trim()),
    )
  const bakeryOfLine = (line: EveningLine) => {
    const direct = lineBakery(line)
    if (direct) return direct
    const bakery = rollOf(line)?.bakery
    return bakery === "Heidbüchel" || bakery === "Moss" || bakery === "Kockartz" ? bakery : ""
  }
  const listed = (line: EveningLine) => {
    const roll = rollOf(line)
    return Boolean(roll && bakeryOfLine(line) === roll.bakery)
  }
  const kept: EveningLine[] = previous.filter((line) => !listed(line))
  for (const bakery of ORDER_BAKERIES) {
    const before = previous.filter((line) => listed(line) && bakeryOfLine(line) === bakery)
    const after = submitted.filter((line) => bakeryOfLine(line) === bakery)
    if (before.length === 0 && after.length === 0) continue
    if (linesMatch(before, after)) {
      kept.push(...after)
      continue
    }
    if (!(await bakeryAcceptsOrder(bakery, day, subscriberId))) {
      return { ok: false as const, error: bakeryClosedText(bakery, day, new Date(), subscriberId) }
    }
    kept.push(...after)
  }
  if (kept.length === 0) return { ok: false as const, error: "Bitte mindestens eine Menge eintragen." }
  return { ok: true as const, lines: kept }
}

function rollLine(roll: PortalProduct, quantity: number, sliced: boolean): EveningLine {
  return { name: orderedBreadName(roll.name, roll.group, sliced, roll.bakery), quantity, article: roll.sku }
}
