"use server"

import { revalidatePath } from "next/cache"

import { writeCancelledOrder } from "@/lib/cancelled-orders"
import { changeDeliveryDate as saveDeliveryDate, changeOrderEmail } from "@/lib/orders"
import { requireOfficeSession } from "@/lib/office-session"
import { productPhotoLookup } from "@/lib/product-photos"
import { listProducts } from "@/lib/products"
import { writePostalShipment } from "@/lib/postal-shipments"
import { getShopifyOrderItems, type ShopifyOrderItem } from "@/lib/shopify"
import { readStoredText, writeDataText } from "@/lib/stored-json"

export type OrderLine = ShopifyOrderItem & { image: string }

export async function changeDeliveryDate(orderId: string, deliveryDate: string) {
  await requireOfficeSession()
  const result = await saveDeliveryDate(orderId, deliveryDate)

  if (result.ok) {
    revalidatePath("/dashboard")
    revalidatePath("/orders")
    revalidatePath("/routes")
  }

  return result
}

export async function orderLines(shopifyOrderId: string): Promise<OrderLine[]> {
  await requireOfficeSession()
  const id = shopifyOrderId.trim()
  if (!id) return []
  const [items, catalog] = await Promise.all([
    getShopifyOrderItems([id]),
    listProducts(),
  ])
  const photo = productPhotoLookup(catalog)
  return (items.get(id) ?? []).map((line) => ({
    ...line,
    image: photo({ name: line.name, article: line.sku }),
  }))
}

export async function setOrderEmail(orderId: string, email: string) {
  await requireOfficeSession()
  const result = await changeOrderEmail(orderId, email)
  if (result.ok) {
    revalidatePath("/dashboard")
    revalidatePath("/orders")
  }
  return result
}

export async function setOrderDeliveryMode(
  orderId: string,
  shopifyOrderId: string,
  mode: "car" | "mail" | "cancel",
) {
  await requireOfficeSession()
  const id = orderId.trim()
  if (!id) return { ok: false as const, error: "Заказ не найден." }
  const shopifyId = shopifyOrderId.trim()
  const cancelled = mode === "cancel"
  const saved = await writeCancelledOrder(id, shopifyId, cancelled)
  if (!saved) {
    return {
      ok: false as const,
      error: cancelled ? "Не удалось отменить заказ." : "Не удалось вернуть заказ в доставку.",
    }
  }
  const mailed = await writePostalShipment(id, mode === "mail")
  if (!mailed) {
    await writeCancelledOrder(id, shopifyId, !cancelled)
    return { ok: false as const, error: "Не удалось сохранить статус." }
  }
  if (cancelled) {
    const dropped = await dropOrderFromSavedRoutes(id)
    if (!dropped) {
      await writeCancelledOrder(id, shopifyId, false)
      return { ok: false as const, error: "Не удалось убрать заказ из маршрута." }
    }
  }
  revalidatePath("/orders")
  revalidatePath("/routes")
  revalidatePath("/driver")
  revalidatePath("/dashboard")
  return { ok: true as const }
}

async function dropOrderFromSavedRoutes(orderId: string) {
  const text = await readStoredText("route-plans.json")
  if (!text) return true
  let plans: Record<string, unknown>
  try {
    plans = JSON.parse(text) as Record<string, unknown>
  } catch {
    return true
  }
  if (!plans || typeof plans !== "object" || Array.isArray(plans)) return true
  let changed = false
  for (const [day, value] of Object.entries(plans)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue
    const plan = value as {
      stopIds?: unknown
      geometry?: unknown
      roadRoute?: boolean
      distanceMeters?: number
      durationSeconds?: number
    }
    if (!Array.isArray(plan.stopIds) || !plan.stopIds.includes(orderId)) continue
    const stopIds = plan.stopIds.filter((stopId) => stopId !== orderId)
    if (stopIds.length === 0) delete plans[day]
    else {
      plan.stopIds = stopIds
      plan.geometry = []
      plan.roadRoute = false
      plan.distanceMeters = 0
      plan.durationSeconds = 0
    }
    changed = true
  }
  if (!changed) return true
  return writeDataText("route-plans.json", `${JSON.stringify(plans, null, 2)}\n`)
}
