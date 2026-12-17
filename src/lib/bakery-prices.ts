import { findSheetPrice, type BakeryPriceRow } from "@/lib/bakery-price-parse"
import { ORDER_BAKERIES } from "@/lib/delivery-bakeries"
import type { ClientBakery } from "@/lib/order-changes"
import { readStoredText, writeDataText } from "@/lib/stored-json"

const OBJECT = "bakery-prices.json"

export type BakeryPriceList = {
  uploadedAt: string
  fileName: string
  rows: BakeryPriceRow[]
}

export type BakeryPriceStore = Partial<Record<ClientBakery, BakeryPriceList>>

export type SheetQuote =
  | { kind: "off" }
  | { kind: "miss"; bakery: ClientBakery }
  | { kind: "price"; bakery: ClientBakery; price: number }

export function isOrderBakery(value: string): value is ClientBakery {
  return (ORDER_BAKERIES as readonly string[]).includes(value)
}

export async function readBakeryPrices(): Promise<BakeryPriceStore> {
  const text = await readStoredText(OBJECT)
  if (!text) return {}
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const store: BakeryPriceStore = {}
    for (const bakery of ORDER_BAKERIES) {
      const list = parseList((parsed as Record<string, unknown>)[bakery])
      if (list) store[bakery] = list
    }
    return store
  } catch {
    return {}
  }
}

export async function writeBakeryPriceList(bakery: ClientBakery, list: BakeryPriceList) {
  const store = await readBakeryPrices()
  store[bakery] = list
  return writeDataText(OBJECT, `${JSON.stringify(store, null, 2)}\n`)
}

export function sheetQuote(store: BakeryPriceStore, bakery: string, name: string): SheetQuote {
  if (!isOrderBakery(bakery)) return { kind: "off" }
  const list = store[bakery]
  if (!list) return { kind: "off" }
  const price = findSheetPrice(list.rows, name)
  if (price == null) return { kind: "miss", bakery }
  return { kind: "price", bakery, price }
}

function parseList(value: unknown): BakeryPriceList | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Partial<BakeryPriceList>
  if (typeof record.uploadedAt !== "string" || typeof record.fileName !== "string" || !Array.isArray(record.rows)) {
    return null
  }
  const rows = record.rows.flatMap((row) => {
    if (!row || typeof row !== "object") return []
    const name = typeof row.name === "string" ? row.name.trim() : ""
    const price = typeof row.price === "number" ? row.price : Number(row.price)
    if (!name || !Number.isFinite(price) || price <= 0 || price > 500) return []
    return [{ name, price }]
  })
  if (rows.length === 0) return null
  return { uploadedAt: record.uploadedAt, fileName: record.fileName, rows }
}
