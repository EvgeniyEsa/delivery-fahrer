import { invoiceRowsFromImage } from "./printen-invoice-image.ts"
import { invoiceRowsFromPdf } from "./printen-invoice-pdf.ts"
import { readReceiptParseCache, writeReceiptParseCache } from "./receipt-parse-cache.ts"
import { receiptNeedsParse } from "./receipt-split-store.ts"
import { listReceipts, readReceiptFile } from "./receipt-store.ts"

export async function fillMissingReceiptParses() {
  const rows = await listReceipts()
  const cache = await readReceiptParseCache()
  let filled = 0
  for (const row of rows) {
    if (!receiptNeedsParse(row) || cache[row.id]) continue
    const text = await parseReceiptText(row.id)
    if (!text) continue
    cache[row.id] = text
    filled += 1
  }
  if (filled > 0) await writeReceiptParseCache(cache)
  return filled
}

async function parseReceiptText(id: string) {
  const file = await readReceiptFile(id)
  if (!file) return ""
  try {
    const rows = file.name.endsWith(".pdf") ? await invoiceRowsFromPdf(file.bytes) : await invoiceRowsFromImage(file.bytes)
    return rows.join("\n")
  } catch {
    return ""
  }
}
