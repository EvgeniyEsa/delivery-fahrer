import { bakeryReceiptParts, collapseSplitReceipts, receiptFileId, splitBakeryReceipt, storedReceiptAlreadySplit } from "@/lib/bakery-receipt-split"
import { invoiceRowsFromImage } from "@/lib/printen-invoice-image"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import { receiptVat, type ReceiptCategory } from "@/lib/receipt-sort"
import { readReceiptFile, type StoredReceipt } from "@/lib/receipt-store"

const BAKERY = /moss|kockartz|heidb/i

export { receiptFileId }

export async function expandBakeryReceipts(rows: readonly StoredReceipt[]): Promise<StoredReceipt[]> {
  const expanded: StoredReceipt[] = []
  for (const row of rows) {
    const split = await splitStoredReceipt(row)
    if (!split) {
      expanded.push(row)
      continue
    }
    expanded.push(...split)
  }
  return collapseSplitReceipts(expanded)
}

async function splitStoredReceipt(row: StoredReceipt) {
  if (!BAKERY.test(row.seller) && row.category !== "printen" && row.category !== "broetli") return null
  const file = await readReceiptFile(row.id)
  if (!file) return null
  let text = ""
  try {
    const rows = file.name.endsWith(".pdf") ? await invoiceRowsFromPdf(file.bytes) : await invoiceRowsFromImage(file.bytes)
    text = rows.join("\n")
  } catch {
    return null
  }
  const split = splitBakeryReceipt(text, row.gross)
  if (!split) return null
  const parts = bakeryReceiptParts(split)
  if (parts.length === 0) return null
  if (storedReceiptAlreadySplit(row, parts)) return null
  return parts.map((part) => receiptPart(row, part.category, part.gross))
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
