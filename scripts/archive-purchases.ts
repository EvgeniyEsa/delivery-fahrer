import { readFile } from "node:fs/promises"

import { createClient } from "@supabase/supabase-js"

import { archiveEveningOrder, archiveShopifyPurchase } from "@/lib/purchase-archive"
import { getShopifyOrderFacts, getShopifyOrderItems } from "@/lib/shopify"

type Version = { at: string | null; lines: Array<{ name: string; article: string; quantity: number }> }
type RecordFile = Record<string, { versions?: Version[] }>

async function readJson(file: string | URL): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, "utf8"))
  } catch {
    return null
  }
}

function recordsFrom(value: unknown): RecordFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const body = value as { key?: unknown; record?: unknown; eveningOrders?: unknown }
  if (typeof body.key === "string" && body.record && typeof body.record === "object") {
    return { [body.key]: body.record as { versions?: Version[] } }
  }
  if (body.eveningOrders && typeof body.eveningOrders === "object" && !Array.isArray(body.eveningOrders)) {
    return body.eveningOrders as RecordFile
  }
  return value as RecordFile
}

async function remoteEvening(): Promise<RecordFile> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return {}
  const response = await fetch(`${url}/storage/v1/object/evening-orders/orders.json`, {
    headers: { authorization: `Bearer ${key}`, apikey: key },
    cache: "no-store",
  })
  if (!response.ok) return {}
  return recordsFrom(JSON.parse(await response.text()))
}

async function archivePortal(label: string, records: RecordFile) {
  let versions = 0
  for (const [key, record] of Object.entries(records)) {
    const split = key.indexOf("|")
    const subscriberId = key.slice(0, split)
    const day = key.slice(split + 1)
    if (!subscriberId || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !record?.versions?.length) continue
    await archiveEveningOrder(subscriberId, day, { versions: record.versions }, false)
    versions += record.versions.length
  }
  console.log(label, versions)
}

async function shopifyOrders() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Supabase is not configured")
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const rows: Array<{
    id: string
    shopify_order_id: string | null
    order_number: string | null
    customer_name: string | null
    customer_phone: string | null
    created_at: string | null
  }> = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("orders")
      .select("id, shopify_order_id, order_number, customer_name, customer_phone, created_at")
      .range(from, from + 999)
    if (error) throw new Error(error.message)
    rows.push(...((data ?? []) as typeof rows))
    if ((data ?? []).length < 1000) break
  }

  const shopifyIds = rows.flatMap((row) => (row.shopify_order_id ? [String(row.shopify_order_id)] : []))
  let items = new Map<string, Array<{ name: string; quantity: number; sku: string; amount: number | null }>>()
  let facts = new Map<string, { deliveryDate: string | null }>()
  try {
    ;[items, facts] = await Promise.all([
      getShopifyOrderItems(shopifyIds),
      getShopifyOrderFacts(shopifyIds),
    ])
  } catch (error) {
    console.log("shopify lines unavailable", error instanceof Error ? error.message : "failed")
  }

  let saved = 0
  for (const row of rows) {
    const shopifyId = row.shopify_order_id ? String(row.shopify_order_id) : ""
    const lines = (shopifyId ? items.get(shopifyId) : undefined)?.map((line) => ({
      name: line.name,
      article: line.sku,
      quantity: line.quantity,
      amount: line.amount,
    })) ?? []
    const ok = await archiveShopifyPurchase({
      id: String(row.id),
      shopifyOrderId: shopifyId,
      orderNumber: row.order_number ?? "",
      customerName: row.customer_name ?? "",
      customerPhone: row.customer_phone ?? "",
      orderedAt: row.created_at,
      deliveryDay: shopifyId ? facts.get(shopifyId)?.deliveryDate ?? null : null,
      lines,
    })
    if (ok) saved += 1
  }
  console.log("shopify", rows.length, "stored", saved)
}

async function main() {
  const root = new URL("../data/", import.meta.url)
  await archivePortal("remote", await remoteEvening())
  await archivePortal("local", recordsFrom(await readJson(new URL("evening-orders.json", root))))
  await archivePortal("landhaus-backup", recordsFrom(await readJson(new URL("landhaus-november-30-removed.json", root))))
  await archivePortal("bismarck-backup", recordsFrom(await readJson(new URL("bismarck-november-removed.json", root))))
  await shopifyOrders()
}

main()
