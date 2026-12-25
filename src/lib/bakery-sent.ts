import nodemailer from "nodemailer"

import { MAILBOX_MISSING, type OutboundMailFile } from "./mail.ts"
import {
  hideSecret,
  mailCopyFields,
  mailboxAddress,
  mailboxPassword,
  SUBMISSION_HOST,
  SUBMISSION_PORT,
  type ComposeDraft,
} from "./mailbox.ts"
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

type BakeryTransport = {
  sendMail: (mail: {
    from: string
    to: string
    subject: string
    text: string
    html?: string
    cc?: string[]
    bcc?: string[]
    attachments?: Array<{ filename: string; content: Buffer; contentType: string }>
  }) => Promise<unknown>
}

type CreateBakeryTransport = (settings: {
  host: string
  port: number
  secure: false
  requireTLS: true
  auth: { user: string; pass: string }
  connectionTimeout: number
  tls: { servername: string }
}) => BakeryTransport

export function bakeryMailSubmission(env: NodeJS.ProcessEnv = process.env) {
  const pass = mailboxPassword(BAKERY_SENT_MAILBOX, env)
  if (!pass) return { ok: false as const, error: MAILBOX_MISSING }
  return {
    ok: true as const,
    host: SUBMISSION_HOST,
    port: SUBMISSION_PORT,
    secure: false as const,
    requireTLS: true as const,
    user: BAKERY_SENT_MAILBOX,
    pass,
    from: mailboxAddress(BAKERY_SENT_MAILBOX),
  }
}

export async function sendBakeryContaboMail(
  to: string,
  subject: string,
  text: string,
  html?: string,
  fromAddress?: string,
  copies?: MailCopies,
  attachments: OutboundMailFile[] = [],
  env: NodeJS.ProcessEnv = process.env,
  createTransport: CreateBakeryTransport = (settings) => nodemailer.createTransport(settings),
) {
  const ready = bakeryMailSubmission(env)
  if (!ready.ok) return ready

  const transport = createTransport({
    host: ready.host,
    port: ready.port,
    secure: ready.secure,
    requireTLS: ready.requireTLS,
    auth: { user: ready.user, pass: ready.pass },
    connectionTimeout: 15_000,
    tls: { servername: ready.host },
  })
  try {
    await transport.sendMail({
      from: fromAddress?.trim() || ready.from,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
      ...mailCopyFields(copies),
      ...(attachments.length > 0
        ? {
            attachments: attachments.map((file) => ({
              filename: file.filename,
              content: Buffer.from(file.bytes),
              contentType: file.contentType,
            })),
          }
        : {}),
    })
    return { ok: true as const }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Письмо не ушло."
    const safe = hideSecret(message, ready.pass).trim()
    return { ok: false as const, error: safe || "Письмо не ушло." }
  }
}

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
  return sendBakeryLetter(to, subject, text, html, sendBakeryContaboMail, (draft) => saveSentCopy(draft), copies, attachments)
}
