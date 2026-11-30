import { connection } from "next/server"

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
  if (!bytes) return new Response("Документ не найден.", { status: 404 })
  const filename = entry.item.replace(/[^\p{L}\p{N} .,_-]+/gu, "").trim() || "document"
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${filename}.pdf"`,
      "cache-control": "private, max-age=3600",
    },
  })
}
