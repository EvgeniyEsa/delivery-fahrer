import { printenItemSort } from "@/lib/printen-ledger"
import { hiddenPrintenKonfekt, type StockRow } from "@/lib/printen-ledger-types"

export const PRINTEN_MIN_STOCK = 5

export type PrintenPickupLine = {
  party: string
  item: string
  ordered: number
  stock: number
  fromStock: number
  missing: number
  refill: number
  image: string
}

export type PrintenNeed = {
  fromStock: number
  missing: number
  refill: number
  bakery: number
}

export function printenNeed(onHand: number, ordered: number): PrintenNeed {
  const stock = Math.max(0, Math.trunc(onHand) || 0)
  const quantity = Math.max(0, Math.trunc(ordered) || 0)
  if (quantity < 1) return { fromStock: 0, missing: 0, refill: 0, bakery: 0 }
  const fromStock = Math.min(quantity, stock)
  const missing = quantity - fromStock
  const refill = Math.max(0, PRINTEN_MIN_STOCK - (stock - fromStock))
  return { fromStock, missing, refill, bakery: missing + refill }
}

export function printenBakeryPieces(lines: PrintenPickupLine[]) {
  return lines.reduce((sum, line) => sum + Math.max(line.missing, 0) + Math.max(line.refill, 0), 0)
}

export function printenOrderLines(
  stock: StockRow[],
  lines: { party: string; item: string; quantity: number }[],
): PrintenPickupLine[] {
  const rows = new Map(stock.map((row) => [`${row.party}\u0000${row.item}`, row]))
  return lines
    .filter((line) => line.quantity > 0 && !hiddenPrintenKonfekt(line.item))
    .map((line) => {
      const onHand = Math.max(rows.get(`${line.party}\u0000${line.item}`)?.left ?? 0, 0)
      const need = printenNeed(onHand, line.quantity)
      return {
        party: line.party,
        item: line.item,
        ordered: line.quantity,
        stock: onHand,
        fromStock: need.fromStock,
        missing: need.missing,
        refill: need.refill,
        image: "",
      }
    })
    .sort((left, right) => left.party.localeCompare(right.party, "de") || printenItemSort(left.item, right.item))
}

export function printenBakeryDelta(
  stock: StockRow[],
  before: { party: string; item: string; quantity: number }[],
  after: { party: string; item: string; quantity: number }[],
  bakery: string,
) {
  const onHand = new Map(stock.map((row) => [`${row.party}\u0000${row.item}`, Math.max(row.left, 0)]))
  const quantity = (lines: { party: string; item: string; quantity: number }[]) => {
    const map = new Map<string, number>()
    for (const line of lines) {
      if (line.party !== bakery || line.quantity <= 0) continue
      map.set(line.item, (map.get(line.item) ?? 0) + line.quantity)
    }
    return map
  }
  const earlier = quantity(before)
  const later = quantity(after)
  const items = [...new Set([...earlier.keys(), ...later.keys()])]
  return items
    .flatMap((item) => {
      const stockLeft = onHand.get(`${bakery}\u0000${item}`) ?? 0
      const extra = printenNeed(stockLeft, later.get(item) ?? 0).bakery - printenNeed(stockLeft, earlier.get(item) ?? 0).bakery
      if (extra < 1) return []
      return [{ name: item, article: "", quantity: extra }]
    })
    .sort((left, right) => printenItemSort(left.name, right.name))
}

export function printenPickup(stock: StockRow[]): PrintenPickupLine[] {
  return stock
    .flatMap((row) => {
      if (hiddenPrintenKonfekt(row.item) || !Number.isInteger(row.sold) || row.sold < 1) return []
      const missing = Math.max(-row.left, 0)
      const fromStock = row.sold - missing
      if (fromStock < 1 && missing < 1) return []
      return [
        {
          party: row.party,
          item: row.item,
          ordered: row.sold,
          stock: row.bought,
          fromStock,
          missing,
          refill: 0,
          image: "",
        },
      ]
    })
    .sort(
      (left, right) =>
        left.party.localeCompare(right.party, "de") || printenItemSort(left.item, right.item),
    )
}
