import { cookies } from "next/headers"
import { connection } from "next/server"
import { renderPageAsImage } from "unpdf"

import { readAuszugFile } from "@/lib/finance-auszug-store"
import { FINANCE_COOKIE, readFinanceGate } from "@/lib/finance-gate"
import { decodeAuszugBytes } from "@/lib/finance-auszug"
import { previewKind } from "@/lib/finance-preview"
import { readReceiptFile } from "@/lib/receipt-store"
import { readFinanceZipReceiptFile } from "@/lib/finance-zip-upload"
import { ELSTER_FILE_NAME, WICHTIGE_COOKIE } from "@/lib/wichtige"
import { readWichtigeGate } from "@/lib/wichtige-gate"
import { readElsterCertificate } from "@/lib/wichtige-store"

export async function GET(request: Request) {
  await connection()
  const token = (await cookies()).get(FINANCE_COOKIE)?.value
  if (!(await readFinanceGate(token, process.env.SESSION_SECRET ?? ""))) {
    return new Response("Нет доступа.", { status: 401 })
  }
  const url = new URL(request.url)
  const kind = url.searchParams.get("kind")
  if (kind === "elster") {
    const wichtige = (await cookies()).get(WICHTIGE_COOKIE)?.value
    if (!(await readWichtigeGate(wichtige, process.env.SESSION_SECRET ?? ""))) {
      return new Response("Нет доступа.", { status: 401 })
    }
    const bytes = await readElsterCertificate()
    if (!bytes || bytes.length === 0) return new Response("Документ не найден.", { status: 404 })
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": "application/x-pkcs12",
        "content-disposition": `attachment; filename="${ELSTER_FILE_NAME}"`,
        "cache-control": "private, no-store",
      },
    })
  }
  const file =
    kind === "receipt"
      ? await readReceiptFile(url.searchParams.get("id") ?? "")
      : kind === "auszug"
        ? await readAuszugFile(url.searchParams.get("id") ?? "")
        : kind === "receipt-draft"
          ? await readFinanceZipReceiptFile(url.searchParams.get("id") ?? "", url.searchParams.get("entry") ?? "")
          : null
  if (!file) return new Response("Документ не найден.", { status: 404 })
  const media = previewKind(file.name, file.bytes)
  if (url.searchParams.get("preview") === "1" && media === "pdf") {
    try {
      const png = await renderPageAsImage(file.bytes, 1, {
        width: 320,
        canvasImport: () => import("@napi-rs/canvas"),
      })
      return new Response(Buffer.from(png), {
        headers: {
          "content-type": "image/png",
          "cache-control": "private, max-age=3600",
        },
      })
    } catch {
      return new Response("PDF не открылся.", { status: 500 })
    }
  }
  const type = media === "pdf" ? "application/pdf" : media === "jpeg" ? "image/jpeg" : media === "png" ? "image/png" : "text/plain; charset=utf-8"
  const body = media === "pdf" || media === "jpeg" || media === "png" ? Buffer.from(file.bytes) : Buffer.from(decodeAuszugBytes(file.bytes), "utf8")
  return new Response(body, {
    headers: {
      "content-type": type,
      "content-disposition": `inline; filename="${safeName(file.name)}"`,
      "cache-control": "private, max-age=3600",
    },
  })
}

function safeName(name: string) {
  return name.replace(/[^\w.\-]+/g, "-").slice(0, 80) || "document"
}
