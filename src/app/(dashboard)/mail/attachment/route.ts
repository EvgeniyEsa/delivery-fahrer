import { connection } from "next/server"

import { letterAttachments } from "@/lib/mail-attachments"
import { mailboxActionAllowed, mailList, mailUid, selectedMailbox } from "@/lib/mailbox"
import { fetchLetterRaw } from "@/lib/mailbox-read"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"

export async function GET(request: Request) {
  await connection()
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  const url = new URL(request.url)
  const user = selectedMailbox(url.searchParams.get("box") ?? "")
  const list = mailList(url.searchParams.get("folder") ?? "")
  const uid = mailUid(url.searchParams.get("uid") ?? "")
  const index = Number(url.searchParams.get("n") ?? "")
  const view = url.searchParams.get("view") === "1"
  if (!uid || !Number.isInteger(index) || index < 0 || !mailboxActionAllowed(user, { office, printen })) {
    return new Response("Нет доступа.", { status: 401 })
  }
  const raw = await fetchLetterRaw(user, uid, process.env, list)
  const file = raw ? letterAttachments(raw)[index] : undefined
  if (!file) return new Response("Вложение не найдено.", { status: 404 })
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "content-type": file.contentType,
      "content-disposition": `${view ? "inline" : "attachment"}; filename="${file.filename.replace(/"/g, "")}"`,
      "cache-control": "private, no-store",
    },
  })
}
