"use server"

import { requireOfficeSession } from "@/lib/office-session"
import { parseCompose, type ComposeFailure } from "@/lib/mailbox"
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
