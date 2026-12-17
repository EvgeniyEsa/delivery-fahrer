"use server"

import { revalidatePath } from "next/cache"

import { syncAmazonOrders } from "@/lib/amazon"
import { requireOfficeSession } from "@/lib/office-session"

export async function pullAmazonOrders() {
  await requireOfficeSession()
  const result = await syncAmazonOrders()
  if (result.ok) revalidatePath("/amazon")
  return result
}
