"use server"

import { redirect } from "next/navigation"

import { requireOfficeSession } from "@/lib/office-session"
import { mailboxTabHref, mailList, mailUid, parseCompose, selectedMailbox, type ComposeFailure } from "@/lib/mailbox"
import { moveToSpam, moveToTrash } from "@/lib/mailbox-read"
import { sendFromMailbox } from "@/lib/mailbox-send"

export type MailSendState = { ok: true } | ComposeFailure | null

export async function sendMailboxLetter(
  _previous: MailSendState,
  formData: FormData,
): Promise<Exclude<MailSendState, null>> {
  await requireOfficeSession()
  const parsed = parseCompose({
    from: String(formData.get("from") ?? ""),
    to: String(formData.get("to") ?? ""),
    subject: String(formData.get("subject") ?? ""),
    body: String(formData.get("body") ?? ""),
  })
  if (!parsed.ok) return parsed
  return sendFromMailbox(parsed.draft)
}

export async function markSpam(
  _previous: ComposeFailure | null,
  formData: FormData,
): Promise<ComposeFailure | null> {
  await requireOfficeSession()
  const user = selectedMailbox(String(formData.get("box") ?? ""))
  const list = mailList(String(formData.get("folder") ?? ""))
  const uid = mailUid(String(formData.get("uid") ?? ""))
  if (!uid) return { ok: false, error: "Письмо не найдено." }
  const moved = await moveToSpam(user, uid, process.env, list)
  if (!moved.ok) return moved
  redirect(mailboxTabHref(user, list))
}

export async function markDeleted(
  _previous: ComposeFailure | null,
  formData: FormData,
): Promise<ComposeFailure | null> {
  await requireOfficeSession()
  const user = selectedMailbox(String(formData.get("box") ?? ""))
  const list = mailList(String(formData.get("folder") ?? ""))
  const uid = mailUid(String(formData.get("uid") ?? ""))
  if (!uid) return { ok: false, error: "Письмо не найдено." }
  const moved = await moveToTrash(user, uid, process.env, list)
  if (!moved.ok) return moved
  redirect(mailboxTabHref(user, list))
}
