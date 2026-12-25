import { connection } from "next/server"

import { documentFile } from "@/lib/printen-expense-file"
import { loadPrintenDocument, printenDocumentId } from "@/lib/printen-documents"
import { printenReceiptVisible } from "@/lib/printen-finance"
import { listLedgerEntries } from "@/lib/printen-ledger"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"
import { expandBakeryReceipts } from "@/lib/receipt-split-store"
import { listReceipts, readReceiptFile } from "@/lib/receipt-store"

export async function GET(request: Request) {
  await connection()
  if (!(await hasOfficeSession()) && !(await hasPrintenSession())) {
    return new Response("Нет доступа.", { status: 401 })
  }
  const id = printenDocumentId(new URL(request.url).searchParams.get("id") ?? "")
  if (!id) return new Response("Документ не найден.", { status: 404 })
  const entry = (await listLedgerEntries()).find((item) => item.documentId === id)
  const receipt = entry ? null : (await expandBakeryReceipts(await listReceipts())).find((item) => item.id === id && printenReceiptVisible(item.category, item.column))
  if (!entry && !receipt) return new Response("Документ не найден.", { status: 404 })
  const stored = receipt ? await readReceiptFile(receipt.id) : null
  const bytes = entry ? await loadPrintenDocument(id) : stored?.bytes ?? null
  const file = bytes ? documentFile(bytes) : null
  if (!bytes || !file) return new Response("Документ не найден.", { status: 404 })
  const filename = (entry?.item ?? receipt?.seller ?? "").replace(/[^\p{L}\p{N} .,_-]+/gu, "").trim() || "document"
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": file.type,
      "content-disposition": `inline; filename="${filename}.${file.ext}"`,
      "cache-control": "private, max-age=3600",
    },
  })
}
