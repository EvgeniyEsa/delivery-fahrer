import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import {
  quoteBasket,
  isBasketBakery,
  type BasketPick,
  type BasketProduct,
} from "@/lib/driver-basket-math"
import { listProducts } from "@/lib/products"
import type { CatalogProduct } from "@/lib/product-types"
import { readDataText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("driver-basket.json")
const NAME = "driver-basket.json"
const SKIP = new Set(["", "Blumen", "Sets", "Printen", "Vify Gift Card", "Kaffee", "Tütte", "Lieferung"])

type SavedDay = {
  lines: BasketPick[]
  charge: number
}

export function driverShelf(products: readonly CatalogProduct[]): BasketProduct[] {
  const rows: BasketProduct[] = []
  for (const product of products) {
    if (product.status !== "active") continue
    if (!isBasketBakery(product.vendor)) continue
    if (SKIP.has(product.type)) continue
    if (product.price == null || !(product.price > 0)) continue
    const name = product.name.trim()
    if (!name) continue
    rows.push({
      id: product.id,
      name,
      sku: product.sku.trim(),
      price: product.price,
      type: product.type,
      bakery: product.vendor,
      image: product.image.trim(),
    })
  }
  return rows.sort(
    (left, right) =>
      left.bakery.localeCompare(right.bakery, "de") || left.name.localeCompare(right.name, "de"),
  )
}

export async function readBasketLines(day: string): Promise<BasketPick[]> {
  const row = (await readStore())[day]
  return row?.lines ?? []
}

export async function readBasketCharge(day: string) {
  const row = (await readStore())[day]
  return row?.charge ?? 0
}

export async function listDriverBaskets(products: readonly CatalogProduct[]) {
  const shelf = driverShelf(products)
  const byId = new Map(products.map((product) => [product.id, product]))
  const rows = Object.entries(await readStore())
    .filter(([day, row]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && row.lines.length > 0)
    .map(([day, row]) => ({
      day,
      charge: row.charge,
      lines: quoteBasket(row.lines, shelf).lines.map((line) => ({
        name: byId.get(line.productId)?.name ?? line.name,
        quantity: line.quantity,
        free: line.free,
        bakery: line.bakery,
      })),
    }))
    .sort((left, right) => right.day.localeCompare(left.day))
  return rows.slice(0, 14)
}

export async function saveBasketDay(day: string, picks: BasketPick[], shelf: readonly BasketProduct[]) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const quote = quoteBasket(picks, shelf)
  const store = await readStore()
  if (quote.lines.length === 0) delete store[day]
  else {
    store[day] = {
      lines: quote.lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
      charge: quote.charge,
    }
  }
  const keys = Object.keys(store).sort()
  if (keys.length > 60) {
    for (const key of keys.slice(0, keys.length - 60)) delete store[key]
  }
  return writeStore(store)
}

async function readStore(): Promise<Record<string, SavedDay>> {
  try {
    return parseStore(JSON.parse(await readDataText(NAME)))
  } catch {
    return {}
  }
}

async function writeStore(store: Record<string, SavedDay>) {
  const body = `${JSON.stringify(store, null, 2)}\n`
  let localOk = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText(NAME, body)
  return remoteOk || localOk
}

function parseStore(value: unknown): Record<string, SavedDay> {
  if (!value || typeof value !== "object") return {}
  const days: Record<string, SavedDay> = {}
  for (const [day, row] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const lines = parseLines(item.lines)
    const charge = typeof item.charge === "number" && Number.isFinite(item.charge) ? item.charge : 0
    if (lines.length === 0) continue
    days[day] = { lines, charge: Math.round(Math.max(0, charge) * 100) / 100 }
  }
  return days
}

function parseLines(value: unknown): BasketPick[] {
  if (!Array.isArray(value)) return []
  const lines: BasketPick[] = []
  for (const row of value) {
    if (!row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const productId = typeof item.productId === "string" ? item.productId.trim() : ""
    const quantity = item.quantity
    if (!productId || productId.length > 80) continue
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity <= 0 || quantity > 30) continue
    lines.push({ productId, quantity })
  }
  return lines.slice(0, 80)
}
