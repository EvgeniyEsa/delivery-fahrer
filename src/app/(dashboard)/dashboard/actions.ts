"use server"

import { refresh, revalidatePath } from "next/cache"

import { setMainMailCover } from "@/lib/evening-orders"
import { importShopifyOrders as saveShopifyOrders } from "@/lib/orders"
import { requireOfficeSession } from "@/lib/office-session"

type CoverMainOrderState = { ok: true; message: string } | { ok: false; error: string } | null

export async function coverMainBakeryOrder(
  _prev: CoverMainOrderState,
  formData: FormData,
): Promise<CoverMainOrderState> {
  await requireOfficeSession()
  const subscriberId = String(formData.get("subscriberId") ?? "").trim()
  const day = String(formData.get("day") ?? "").trim()
  const remove = formData.get("remove") === "1"
  if (!subscriberId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { ok: false, error: "Заказ не найден." }
  }
  const result = await setMainMailCover(subscriberId, day, !remove)
  if (!result.ok) return result
  revalidatePath("/dashboard")
  revalidatePath("/subscriptions")
  refresh()
  return {
    ok: true,
    message: remove
      ? "Отметка снята. Этот заказ снова может уйти в вечернее письмо."
      : "Отмечено. Эти количества не уйдут в Nachbestellung в 21:01.",
  }
}

export async function importShopifyOrders() {
  await requireOfficeSession()
  const result = await saveShopifyOrders()

  if (result.ok) {
    revalidatePath("/dashboard")
    revalidatePath("/orders")
    refresh()
  }

  return result
}
