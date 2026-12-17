import { sendTextMail } from "./mail.ts"
import { mailboxAddress, type ComposeDraft } from "./mailbox.ts"
import { saveSentCopy } from "./mailbox-read.ts"

export const BAKERY_SENT_MAILBOX = "info" as const

type Sender = (
  to: string,
  subject: string,
  text: string,
  html?: string,
  fromAddress?: string,
) => Promise<{ ok: true } | { ok: false; error: string }>

export async function sendBakeryLetter(
  to: string,
  subject: string,
  text: string,
  html: string | undefined,
  send: Sender,
  keep: (draft: ComposeDraft) => Promise<void>,
) {
  const sent = await send(to, subject, text, html, mailboxAddress(BAKERY_SENT_MAILBOX))
  if (sent.ok) await keep({ from: BAKERY_SENT_MAILBOX, to, subject, body: text }).catch(() => undefined)
  return sent
}

export function deliverBakeryLetter(to: string, subject: string, text: string, html?: string) {
  return sendBakeryLetter(to, subject, text, html, sendTextMail, (draft) => saveSentCopy(draft))
}
