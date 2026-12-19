"use server"

import { fillMissingOrderItems, getOrders } from "@/lib/amazon-sp-api"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"

export async function loadAmazonSpOrders() {
  return getOrders()
}

export async function fillMissingAmazonItems(orderIds: string[]) {
  if (!(await hasOfficeSession()) && !(await hasPrintenSession())) {
    return { ok: false as const, error: "Нужен вход.", remaining: orderIds.length }
  }
  const ids = orderIds.filter((orderId) => typeof orderId === "string" && orderId.length > 0).slice(0, 600)
  try {
    const result = await fillMissingOrderItems(ids, 8)
    return { ok: true as const, remaining: result.remaining }
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Amazon не отдал названия",
      remaining: ids.length,
    }
  }
}
