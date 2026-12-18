"use server"

import { getOrders } from "@/lib/amazon-sp-api"

export async function loadAmazonSpOrders() {
  return getOrders()
}
