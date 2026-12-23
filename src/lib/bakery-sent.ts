import { sendTextMail, type OutboundMailFile } from "./mail.ts"
import { mailboxAddress, type ComposeDraft } from "./mailbox.ts"
import { saveSentCopy } from "./mailbox-read.ts"

export const BAKERY_SENT_MAILBOX = "bestellungen" as const

type MailCopies = { cc?: string[]; bcc?: string[] }

type Sender = (
  to: string,
  subject: string,
  text: string,
  html?: string,
  fromAddress?: string,
  copies?: MailCopies,
  attachments?: OutboundMailFile[],
) => Promise<{ ok: true } | { ok: false; error: string }>

export async function sendBakeryLetter(
  to: string,
  subject: string,
  text: string,
  html: string | undefined,
  send: Sender,
  keep: (draft: ComposeDraft) => Promise<void>,
  copies?: MailCopies,
  attachments: OutboundMailFile[] = [],
) {
  const sent = await send(to, subject, text, html, mailboxAddress(BAKERY_SENT_MAILBOX), copies, attachments)
  if (sent.ok) {
    await keep({
      from: BAKERY_SENT_MAILBOX,
      to,
      subject,
      body: text,
      bcc: copies?.bcc,
      ...(attachments.length > 0 ? { attachments } : {}),
    }).catch(() => undefined)
  }
  return sent
}

export function deliverBakeryLetter(
  to: string,
  subject: string,
  text: string,
  html?: string,
  copies?: MailCopies,
  attachments: OutboundMailFile[] = [],
) {
  return sendBakeryLetter(to, subject, text, html, sendTextMail, (draft) => saveSentCopy(draft), copies, attachments)
}
