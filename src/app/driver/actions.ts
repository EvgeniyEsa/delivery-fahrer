"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { storeBakeryNote } from "@/lib/bakery-notes"
import { storeDeliveryProof } from "@/lib/delivery-proof"
import { storePostalTicket } from "@/lib/postal-ticket-store"
import { writeDriverCorrection, readDriverCorrections } from "@/lib/driver-corrections"
import { notifyDriverCorrection, sameDriverCorrection } from "@/lib/driver-correction-notice"
import { storeFuelPhoto, storeMeterPhoto } from "@/lib/driver-fuel-photo"
import { awardDriverStart, markFuelPhoto, rememberDriverDay } from "@/lib/driver-pay"
import type { ShiftClose } from "@/lib/driver-pay-math"
import { saveDriverHome as writeDriverHome } from "@/lib/driver-home"
import { notifyDeliveredOnDeparture } from "@/lib/delivery-whatsapp"
import { driverPreview } from "@/lib/data-scope"
import { listDeliveryTimes, recordDeliveryTime } from "@/lib/delivery-log"
import { recordDeliveryReason } from "@/lib/delivery-reasons"
import { isDeliveryReason } from "@/lib/delivery-reasons"
import { eveningOrderKey, listEveningOrders } from "@/lib/evening-orders"
import { archiveStandingDelivery } from "@/lib/purchase-archive"
import { listSubscribers } from "@/lib/subscribers"
import { closeDriverSession, requireDriverSession } from "@/lib/driver-auth"
import { markOrderDelivered as saveDelivered } from "@/lib/orders"
import { bakeryFromName } from "@/lib/product-photos"
import { addDays, todayInBerlin } from "@/lib/delivery-date"
import { berlinDayOf } from "@/lib/driver-time"
import { driverCalendarBounds, mergeDriverDays } from "@/lib/driver-calendar"
import { readDriverDays, writeDriverDays } from "@/lib/driver-days"
import { driverShelf, saveBasketDay } from "@/lib/driver-basket"
import { BASKET_MAX, type BasketPick } from "@/lib/driver-basket-math"
import { listProducts } from "@/lib/products"

export async function deliveredStopIds(day: string, ids: string[]) {
  await requireDriverSession()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return []
  const wanted = ids.filter((id) => typeof id === "string" && id.length > 0 && id.length < 200).slice(0, 120)
  const times = await listDeliveryTimes()
  return wanted.flatMap((id) => {
    const at = times.get(id)
    return at ? [{ id, at }] : []
  })
}

export async function saveStopDelivered(stopId: string, shopify: boolean, day = "", at = "", reason = "") {
  await requireDriverSession()
  const id = stopId.trim()
  if (!id) return { ok: false as const, error: "Не указана остановка" }

  const saved = await recordDeliveryTime(id, at)
  if (!saved.ok) return { ok: false as const, error: saved.error }
  const note = reason.trim()
  if (isDeliveryReason(note)) {
    try {
      const noted = await recordDeliveryReason(id, note)
      if (!noted.ok) return { ok: false as const, error: "Не удалось сохранить причину" }
    } catch {
      return { ok: false as const, error: "Не удалось сохранить причину" }
    }
  }
  if (!driverPreview()) {
    await rememberStandingPurchase(id, saved.deliveredAt)
    await rememberDriverWork(day, saved.deliveredAt)
  }

  if (shopify && !driverPreview()) {
    const result = await saveDelivered(id)
    if (!result.ok) return { ok: false as const, error: result.error }
  }

  revalidatePath("/driver")
  return { ok: true as const, deliveredAt: saved.deliveredAt }
}

export async function confirmStopDelivered(formData: FormData) {
  await requireDriverSession()
  const stopId = String(formData.get("stopId") ?? "").trim()
  const shopifyOrder = formData.get("shopify") === "1"
  const rawDay = String(formData.get("day") ?? "")
  const day = /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? rawDay : ""
  const back = day ? `/driver?day=${day}` : "/driver"

  if (!stopId) redirect(`${back}${day ? "&" : "?"}error=save`)

  const saved = await recordDeliveryTime(stopId)
  if (!saved.ok) redirect(`${back}${day ? "&" : "?"}error=save`)
  if (!driverPreview()) {
    await rememberStandingPurchase(stopId, saved.deliveredAt)
    await rememberDriverWork(day, saved.deliveredAt)
  }

  if (shopifyOrder && !driverPreview()) {
    const result = await saveDelivered(stopId)
    if (!result.ok) redirect(`${back}${day ? "&" : "?"}error=save`)
  }

  revalidatePath("/driver")
  redirect(back)
}

export async function notifyDeliveredCustomer(day: string, nextStopId: string) {
  await requireDriverSession()
  const date = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ""
  const id = nextStopId.trim()
  if (!date || !id || id.startsWith("pick:") || id.startsWith("self:") || driverPreview()) return
  try {
    await notifyDeliveredOnDeparture(date, id)
  } catch (error) {
    console.error("[whatsapp]", error instanceof Error ? error.message : "failed")
  }
}

export async function saveDriverHome(formData: FormData) {
  await requireDriverSession()
  const day = String(formData.get("day") ?? "")
  const back = /^\d{4}-\d{2}-\d{2}$/.test(day) ? `/driver?day=${day}` : "/driver"
  const name = String(formData.get("name") ?? "").trim()
  const address = String(formData.get("address") ?? "").trim()
  if (!name || !address) {
    redirect(`${back}${back.includes("?") ? "&" : "?"}error=home`)
  }
  if (driverPreview()) redirect(back)

  const saved = await writeDriverHome(name, address)
  if (!saved.ok) redirect(`${back}${back.includes("?") ? "&" : "?"}error=home`)

  revalidatePath("/driver")
  redirect(back)
}

export async function saveBakeryNote(formData: FormData) {
  await requireDriverSession()
  const day = String(formData.get("day") ?? "")
  const bakery = bakeryFromName(String(formData.get("bakery") ?? ""))
  const photo = formData.get("photo")
  if (!bakery || !(photo instanceof File)) {
    return { ok: false as const, error: "Foto konnte nicht gelesen werden" }
  }
  const saved = await storeBakeryNote(day, bakery, new Uint8Array(await photo.arrayBuffer()))
  if (saved.ok) {
    revalidatePath("/bakery")
    revalidatePath("/driver")
  }
  return saved
}

export async function saveDeliveryProof(formData: FormData) {
  await requireDriverSession()
  const day = String(formData.get("day") ?? "")
  const stopId = String(formData.get("stopId") ?? "")
  const photo = formData.get("photo")
  if (!(photo instanceof File)) {
    return { ok: false as const, error: "Foto konnte nicht gelesen werden" }
  }
  const saved = await storeDeliveryProof(day, stopId, new Uint8Array(await photo.arrayBuffer()))
  if (saved.ok) revalidatePath("/driver")
  return saved
}

export async function savePostalTicket(formData: FormData) {
  await requireDriverSession()
  const day = String(formData.get("day") ?? "")
  const orderId = String(formData.get("order") ?? "")
  const photo = formData.get("photo")
  if (!(photo instanceof File)) return { ok: false as const }
  const src = await storePostalTicket(day, orderId, new Uint8Array(await photo.arrayBuffer()))
  if (!src) return { ok: false as const }
  revalidatePath("/driver")
  return { ok: true as const, src }
}

export async function saveDriverCorrection(input: {
  day: string
  stopId: string
  itemKey: string
  quantity: number
  name: string
  clear: boolean
}) {
  await requireDriverSession()
  const quantity = input.quantity
  const name = input.name.trim()
  if (!input.clear && (!Number.isInteger(quantity) || quantity < 0 || quantity > 999 || name.length > 80)) {
    return { ok: false as const }
  }
  const next = input.clear ? null : { quantity, name }
  const previous = (await readDriverCorrections(input.day))[input.stopId]?.[input.itemKey] ?? null
  const saved = await writeDriverCorrection(input.day, input.stopId, input.itemKey, next)
  if (!saved) return { ok: false as const }
  if (!driverPreview() && !sameDriverCorrection(previous, next)) {
    await notifyDriverCorrection({
      day: input.day,
      stopId: input.stopId,
      itemKey: input.itemKey,
      next,
    })
    revalidatePath("/dashboard")
  }
  revalidatePath("/driver")
  return { ok: true as const }
}

export async function settleDriverDay(day: string, row: ShiftClose) {
  await requireDriverSession()
  if (driverPreview()) return { ok: true as const }
  const saved = await rememberDriverDay(day, row)
  if (!saved) return { ok: false as const }
  revalidatePath("/driver")
  revalidatePath("/pay")
  revalidatePath("/drivers")
  return { ok: true as const }
}

export async function saveMeterPhoto(formData: FormData) {
  await requireDriverSession()
  const day = String(formData.get("day") ?? "")
  const which = String(formData.get("which") ?? "")
  const photo = formData.get("photo")
  if (which !== "start" && which !== "end") return { ok: false as const }
  if (!(photo instanceof File)) return { ok: false as const }
  if (driverPreview()) return { ok: true as const }
  const stored = await storeMeterPhoto(day, which, new Uint8Array(await photo.arrayBuffer()))
  return { ok: stored }
}

export async function saveFuelPhoto(formData: FormData) {
  await requireDriverSession()
  const day = String(formData.get("day") ?? "")
  const photo = formData.get("photo")
  if (!(photo instanceof File)) return { ok: false as const }
  if (driverPreview()) return { ok: true as const }
  const stored = await storeFuelPhoto(day, new Uint8Array(await photo.arrayBuffer()))
  if (!stored) return { ok: false as const }
  await markFuelPhoto(day)
  revalidatePath("/pay")
  revalidatePath("/drivers")
  return { ok: true as const }
}

export async function loadDriverShelf() {
  await requireDriverSession()
  return driverShelf(await listProducts())
}

export async function saveDriverBasket(
  _prev: { saved: boolean; error: string },
  formData: FormData,
): Promise<{ saved: boolean; error: string }> {
  await requireDriverSession()
  const day = String(formData.get("day") ?? "")
  if (day !== addDays(todayInBerlin(), 1)) {
    return { saved: false, error: "Der Korb gilt nur für morgen." }
  }
  if (driverPreview()) return { saved: true, error: "" }
  let parsed: unknown
  try {
    parsed = JSON.parse(String(formData.get("lines") ?? "[]"))
  } catch {
    return { saved: false, error: "Die Auswahl konnte nicht gespeichert werden." }
  }
  try {
    const saved = await saveBasketDay(day, basketPicks(parsed), driverShelf(await listProducts()))
    if (!saved) return { saved: false, error: "Die Auswahl konnte nicht gespeichert werden." }
  } catch {
    return { saved: false, error: "Die Auswahl konnte nicht gespeichert werden." }
  }
  revalidatePath("/driver")
  revalidatePath("/pay")
  revalidatePath("/drivers")
  return { saved: true, error: "" }
}

function basketPicks(value: unknown): BasketPick[] {
  if (!Array.isArray(value)) return []
  const lines: BasketPick[] = []
  for (const row of value) {
    if (!row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const productId = typeof item.productId === "string" ? item.productId.trim() : ""
    const quantity = item.quantity
    if (!productId || productId.length > 80) continue
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity <= 0 || quantity > BASKET_MAX) continue
    lines.push({ productId, quantity })
  }
  return lines.slice(0, 80)
}

export async function saveDriverDays(dates: string[]) {
  await requireDriverSession()
  const today = todayInBerlin()
  const { max } = driverCalendarBounds(today)
  const existing = await readDriverDays()
  const clean = mergeDriverDays(existing.dates, dates, today, max)
  if (driverPreview()) return { ok: true as const }
  const saved = await writeDriverDays(clean, today)
  if (!saved) return { ok: false as const }
  revalidatePath("/driver")
  return { ok: true as const }
}

export async function beginDriverDay() {
  await requireDriverSession()
  if (driverPreview()) return { ok: true as const, points: 0, total: 0 }
  const result = await awardDriverStart(todayInBerlin(), new Date())
  if (result.ok) {
    revalidatePath("/driver")
    revalidatePath("/pay")
  revalidatePath("/drivers")
  }
  return result
}

export async function logoutDriver() {
  await closeDriverSession()
  redirect("/driver/login")
}

async function rememberDriverWork(day: string, deliveredAt: string) {
  const when = new Date(deliveredAt)
  if (Number.isNaN(when.getTime())) return
  const workDay = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : berlinDayOf(when)
  if (!workDay) return
  await awardDriverStart(workDay, when)
}

const STANDING_STOP = /^sub:([^:]+):(\d{4}-\d{2}-\d{2})$/

async function rememberStandingPurchase(stopId: string, deliveredAt: string) {
  const match = STANDING_STOP.exec(stopId)
  if (!match?.[1] || !match[2]) return
  try {
    const evening = await listEveningOrders()
    if ((evening.get(eveningOrderKey(match[1], match[2])) ?? []).length > 0) return
    const subscriber = (await listSubscribers()).find((item) => item.id === match[1])
    if (!subscriber) return
    await archiveStandingDelivery({
      subscriberId: subscriber.id,
      day: match[2],
      deliveredAt,
      lines: subscriber.products,
      deliveryPrice: subscriber.deliveryPrice,
    })
  } catch (error) {
    console.error("[purchase-archive]", error instanceof Error ? error.message : error)
  }
}
