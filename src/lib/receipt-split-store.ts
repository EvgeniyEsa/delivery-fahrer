import { bakeryReceiptParts, collapseSplitReceipts, receiptFileId, splitBakeryReceipt, storedReceiptAlreadySplit } from "./bakery-receipt-split.ts"
import { readReceiptParseCache, type ReceiptParseCache } from "./receipt-parse-cache.ts"
import { receiptVat, type ReceiptCategory } from "./receipt-sort.ts"
import type { StoredReceipt } from "./receipt-store.ts"

const BAKERY = /moss|kockartz|heidb/i

export { receiptFileId }

export async function expandBakeryReceipts(rows: readonly StoredReceipt[], cache?: ReceiptParseCache): Promise<StoredReceipt[]> {
  const parsed = cache ?? (await readReceiptParseCache())
  const expanded: StoredReceipt[] = []
  for (const row of rows) {
    const split = splitFromCache(row, parsed)
    if (!split) {
      expanded.push(row)
      continue
    }
    expanded.push(...split)
  }
  return collapseSplitReceipts(expanded)
}

function splitFromCache(row: StoredReceipt, cache: ReceiptParseCache) {
  if (!receiptNeedsParse(row)) return null
  const text = cache[row.id]
  if (!text) return null
  const split = splitBakeryReceipt(text, row.gross)
  if (!split) return null
  const parts = bakeryReceiptParts(split)
  if (parts.length === 0) return null
  if (storedReceiptAlreadySplit(row, parts)) return null
  return parts.map((part) => receiptPart(row, part.category, part.gross))
}

export function receiptNeedsParse(row: { seller: string; category: string }) {
  return BAKERY.test(row.seller) || row.category === "printen" || row.category === "broetli"
}

function receiptPart(row: StoredReceipt, category: ReceiptCategory, gross: number): StoredReceipt {
  const vat = receiptVat(gross, category)
  return {
    ...row,
    id: `${row.id}:${category}`,
    category,
    gross,
    net: vat.net,
    vat: vat.vat,
    rate: vat.rate,
    counted: vat.counted,
  }
}
