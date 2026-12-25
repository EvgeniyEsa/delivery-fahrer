"use server"

import { revalidatePath } from "next/cache"

import { keepBakeryLines, type PortalOrderState } from "@/app/order/[token]/actions"
import { aboSubscriberId } from "@/lib/abo-cabinet"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { sameWeekdayOrderDays } from "@/lib/abo-weekday-repeat"
import {
  aboHousehold,
  catalogRolls,
  formatPortalDay,
  openOrderBakeries,
  portalDayOrder,
  portalNote,
  portalOrderBounds,
  portalSubscriber,
} from "@/lib/b2b-portals"
import { orderedBreadName } from "@/lib/delivery-bakeries"
import { saveEveningOrder } from "@/lib/evening-orders"
import { dayIsPaused } from "@/lib/subscription-pause"
import type { OrderVersion } from "@/lib/order-changes"

export async function submitAboOrder(
  _previous: PortalOrderState,
  formData: FormData,
): Promise<PortalOrderState> {
  const token = String(formData.get("token") ?? "").trim()
  const subscriberId = aboSubscriberId(token)
  if (!subscriberId || !(await portalSessionMatches(subscriberId))) {
    return { ok: false, error: "Dieser Bestelllink ist ungültig." }
  }
  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber || subscriber.segment !== "b2c") {
    return { ok: false, error: "Dieser Bestelllink ist ungültig." }
  }

  const rolls = await catalogRolls()
  const lines = []
  for (const roll of rolls) {
    const raw = String(formData.get(`qty-${roll.id}`) ?? "").trim()
    if (!raw) continue
    const quantity = Number(raw)
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) {
      return { ok: false, error: "Bitte ganze Mengen von 0 bis 999 eintragen." }
    }
    if (quantity === 0) continue
    lines.push({
      name: orderedBreadName(roll.name, roll.group, formData.get(`slice-${roll.id}`) === "1", roll.bakery),
      quantity,
      article: roll.sku,
    })
  }
  if (lines.length === 0) return { ok: false, error: "Bitte mindestens eine Menge eintragen." }

  const day = String(formData.get("day") ?? "")
  const bounds = portalOrderBounds()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < bounds.min || day > bounds.max) {
    return { ok: false, error: "Dieses Datum kann nicht bestellt werden." }
  }
  const household = await aboHousehold(subscriberId)
  const scope = String(formData.get("scope") ?? "")
  const days = scope === "weekday" ? await weekdayDates(day, bounds, subscriberId, household.pauses) : repeatDates(formData, day, bounds)
  if (!Array.isArray(days)) return days
  if (days.some((item) => dayIsPaused(household.pauses, item))) {
    return { ok: false, error: "Das Abo ist an einem der gewählten Tage pausiert." }
  }

  const prepared = []
  for (const item of days) {
    const target = await portalDayOrder(subscriberId, item)
    const accepted = await keepBakeryLines(lines, target.lines, item, target.subscriberId, rolls)
    if (!accepted.ok) {
      if (scope === "weekday" && item !== day) continue
      return { ok: false, error: days.length > 1 ? `${formatPortalDay(item)}: ${accepted.error}` : accepted.error }
    }
    prepared.push({ id: target.subscriberId, day: item, lines: accepted.lines })
  }

  let versions: OrderVersion[] = []
  let changed = false
  let savedLines = lines
  for (const item of prepared) {
    const saved = await saveEveningOrder(item.id, item.day, item.lines)
    if (!saved.ok) return { ok: false, error: "Die Bestellung konnte nicht gespeichert werden." }
    changed = changed || saved.changed
    if (item.day !== day) continue
    savedLines = item.lines
    versions = saved.record.versions.map((version) => ({
      at: version.at,
      lines: version.lines.map(({ name, quantity }) => ({ name, quantity })),
    }))
  }

  revalidatePath("/driver")
  revalidatePath("/routes")
  revalidatePath("/subscriptions")
  revalidatePath("/orders")
  revalidatePath("/dashboard")
  revalidatePath("/invoices")
  revalidatePath(`/abo/${token}`)
  return {
    ok: true,
    pieces: savedLines.reduce((sum, line) => sum + line.quantity, 0),
    lines: portalNote(rolls, savedLines),
    versions,
    changed,
    savedDays: prepared.map((item) => item.day),
  }
}

async function weekdayDates(
  day: string,
  bounds: { min: string; max: string },
  subscriberId: string,
  pauses: Parameters<typeof dayIsPaused>[0],
) {
  const candidates = sameWeekdayOrderDays(day, bounds.min, bounds.max, (item) => dayIsPaused(pauses, item))
  const open: string[] = []
  for (const item of candidates) {
    if ((await openOrderBakeries(item, subscriberId)).length === 0) continue
    open.push(item)
  }
  return open.length > 0 ? open : [day]
}

function repeatDates(formData: FormData, day: string, bounds: { min: string; max: string }) {
  if (String(formData.get("scope") ?? "") !== "all") return [day]
  const days = [day]
  for (const value of formData.getAll("repeat")) {
    const extra = String(value)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(extra) || extra < bounds.min || extra > bounds.max) {
      return { ok: false as const, error: "Dieses Datum kann nicht bestellt werden." }
    }
    if (!days.includes(extra)) days.push(extra)
  }
  days.sort()
  if (days.length > 31) return { ok: false as const, error: "Bitte höchstens 31 Tage auf einmal wählen." }
  return days
}
