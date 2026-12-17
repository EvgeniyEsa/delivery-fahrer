import { connection } from "next/server"

import { documentFile } from "@/lib/printen-expense-file"
import { loadPrintenDocument, printenDocumentId } from "@/lib/printen-documents"
import { listLedgerEntries } from "@/lib/printen-ledger"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"

export async function GET(request: Request) {
  await connection()
  if (!(await hasOfficeSession()) && !(await hasPrintenSession())) {
    return new Response("Нет доступа.", { status: 401 })
  }
  const id = printenDocumentId(new URL(request.url).searchParams.get("id") ?? "")
  if (!id) return new Response("Документ не найден.", { status: 404 })
  const entry = (await listLedgerEntries()).find((item) => item.documentId === id)
  if (!entry) return new Response("Документ не найден.", { status: 404 })
  const bytes = await loadPrintenDocument(id)
  const file = bytes ? documentFile(bytes) : null
  if (!bytes || !file) return new Response("Документ не найден.", { status: 404 })
  const filename = entry.item.replace(/[^\p{L}\p{N} .,_-]+/gu, "").trim() || "document"
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": file.type,
      "content-disposition": `inline; filename="${filename}.${file.ext}"`,
      "cache-control": "private, max-age=3600",
    },
  })
}
