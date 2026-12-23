import { roundMoney } from "./invoice-math.ts"
import type { PurchaseLine } from "./profit-entities.ts"

export type CatalogPriceRow = {
  sku: string
  name: string
  price: number | null
}

export type CatalogMismatch = {
  sku: string
  name: string
  catalog: number
  bruttopreis: number
}

export function catalogPurchaseMismatches(catalog: CatalogPriceRow[], lines: PurchaseLine[]): CatalogMismatch[] {
  const latest = new Map<string, PurchaseLine>()
  for (const line of lines) latest.set(line.sku, line)
  const mismatches: CatalogMismatch[] = []
  for (const product of catalog) {
    const line = latest.get(product.sku)
    if (!line || product.price == null) continue
    if (roundMoney(product.price) === roundMoney(line.bruttopreis)) continue
    mismatches.push({
      sku: product.sku,
      name: product.name || line.name,
      catalog: roundMoney(product.price),
      bruttopreis: roundMoney(line.bruttopreis),
    })
  }
  return mismatches
}
