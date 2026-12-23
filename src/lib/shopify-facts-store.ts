import { readDataText, writeDataText } from "./stored-json.ts"
import type { ShopifyOrderFacts, ShopifyOrderItem } from "./shopify.ts"

const FACTS_NAME = "shopify-order-facts.json"
const ITEMS_NAME = "shopify-order-items.json"

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function readFact(value: unknown): ShopifyOrderFacts | null {
  const row = asRecord(value)
  if (!row) return null
  const deliveryDate = row.deliveryDate == null ? null : row.deliveryDate
  if (deliveryDate != null && typeof deliveryDate !== "string") return null
  if (typeof row.comment !== "string") return null
  if (typeof row.refunded !== "boolean") return null
  if (typeof row.email !== "string") return null
  if (typeof row.createdAt !== "string") return null
  return {
    deliveryDate,
    comment: row.comment,
    refunded: row.refunded,
    email: row.email,
    createdAt: row.createdAt,
  }
}

function readItem(value: unknown): ShopifyOrderItem | null {
  const row = asRecord(value)
  if (!row) return null
  if (typeof row.name !== "string" || !row.name.trim()) return null
  const quantity = Number(row.quantity)
  if (!Number.isFinite(quantity) || quantity <= 0) return null
  if (typeof row.sku !== "string") return null
  const amount = row.amount == null ? null : Number(row.amount)
  if (amount != null && !Number.isFinite(amount)) return null
  return { name: row.name, quantity, sku: row.sku, amount }
}

export function parseShopifyFacts(value: unknown) {
  const facts = new Map<string, ShopifyOrderFacts>()
  const record = asRecord(value)
  if (!record) return facts
  for (const [id, row] of Object.entries(record)) {
    const fact = readFact(row)
    if (id && fact) facts.set(id, fact)
  }
  return facts
}

export function parseShopifyItems(value: unknown) {
  const items = new Map<string, ShopifyOrderItem[]>()
  const record = asRecord(value)
  if (!record) return items
  for (const [id, rows] of Object.entries(record)) {
    if (!id || !Array.isArray(rows)) continue
    const lines = rows.flatMap((row) => {
      const item = readItem(row)
      return item ? [item] : []
    })
    if (lines.length > 0) items.set(id, lines)
  }
  return items
}

export function mergeShopifyFacts(
  saved: Map<string, ShopifyOrderFacts>,
  fresh: Map<string, ShopifyOrderFacts>,
) {
  const merged = new Map(saved)
  for (const [id, fact] of fresh) merged.set(id, fact)
  return merged
}

export function mergeShopifyItems(
  saved: Map<string, ShopifyOrderItem[]>,
  fresh: Map<string, ShopifyOrderItem[]>,
) {
  const merged = new Map(saved)
  for (const [id, lines] of fresh) merged.set(id, lines)
  return merged
}

export function storedFactsFor(saved: Map<string, ShopifyOrderFacts>, ids: string[]) {
  const facts = new Map<string, ShopifyOrderFacts>()
  for (const id of ids) {
    const fact = saved.get(id)
    if (fact) facts.set(id, fact)
  }
  return facts
}

export function storedItemsFor(saved: Map<string, ShopifyOrderItem[]>, ids: string[]) {
  const items = new Map<string, ShopifyOrderItem[]>()
  for (const id of ids) {
    const lines = saved.get(id)
    if (lines) items.set(id, lines)
  }
  return items
}

async function readJson(name: string) {
  try {
    return JSON.parse(await readDataText(name)) as unknown
  } catch {
    return null
  }
}

export async function readStoredShopifyFacts() {
  return parseShopifyFacts(await readJson(FACTS_NAME))
}

export async function readStoredShopifyItems() {
  return parseShopifyItems(await readJson(ITEMS_NAME))
}

export async function writeStoredShopifyFacts(fresh: Map<string, ShopifyOrderFacts>) {
  if (fresh.size === 0) return false
  const merged = mergeShopifyFacts(await readStoredShopifyFacts(), fresh)
  return writeDataText(FACTS_NAME, `${JSON.stringify(Object.fromEntries(merged), null, 2)}\n`)
}

export async function writeStoredShopifyItems(fresh: Map<string, ShopifyOrderItem[]>) {
  if (fresh.size === 0) return false
  const merged = mergeShopifyItems(await readStoredShopifyItems(), fresh)
  return writeDataText(ITEMS_NAME, `${JSON.stringify(Object.fromEntries(merged), null, 2)}\n`)
}
