import nodemailer from "nodemailer"

import { sendTextMail } from "./mail.ts"
import { saveSentCopy } from "./mailbox-read.ts"
import {
  hideSecret,
  mailCopyFields,
  mailboxAddress,
  prepareSubmission,
  type ComposeDraft,
  type ComposeFailure,
  type SubmissionSettings,
} from "./mailbox.ts"

type SiteSender = (
  to: string,
  subject: string,
  text: string,
  html?: string,
  fromAddress?: string,
  copies?: { cc?: string[]; bcc?: string[] },
) => Promise<{ ok: true } | { ok: false; error: string }>

export async function deliverViaSubmission(
  settings: SubmissionSettings,
  draft: ComposeDraft,
): Promise<{ ok: true } | ComposeFailure> {
  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    requireTLS: settings.requireTLS,
    auth: { user: settings.authUser, pass: settings.authPass },
    connectionTimeout: 15_000,
    tls: { servername: settings.host },
  })
  try {
    await transport.sendMail({
      from: settings.from,
      to: draft.to,
      subject: draft.subject,
      text: draft.body,
      ...mailCopyFields(draft),
      attachments: (draft.attachments ?? []).map((file) => ({
        filename: file.filename,
        content: Buffer.from(file.bytes),
        contentType: file.contentType,
      })),
    })
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Письмо не ушло."
    const safe = hideSecret(message, settings.authPass).trim()
    return { ok: false, error: safe || "Письмо не ушло." }
  }
}

export async function sendComposeViaContabo(
  draft: ComposeDraft,
  env: NodeJS.ProcessEnv = process.env,
  deliver: (
    settings: SubmissionSettings,
    draft: ComposeDraft,
  ) => Promise<{ ok: true } | ComposeFailure> = deliverViaSubmission,
  keep: (draft: ComposeDraft, env: NodeJS.ProcessEnv) => Promise<void> = saveSentCopy,
  copyWaitMs = 2_000,
): Promise<{ ok: true } | ComposeFailure> {
  const ready = prepareSubmission(draft, env)
  if (!ready.ok) return ready
  const sent = await deliver(ready.settings, draft)
  if (!sent.ok) return sent
  const copy = keep(draft, env).catch(() => undefined)
  await Promise.race([copy, new Promise((resolve) => setTimeout(resolve, copyWaitMs))])
  return { ok: true }
}

export async function sendFromMailbox(
  draft: ComposeDraft,
  env: NodeJS.ProcessEnv = process.env,
  send: SiteSender = sendTextMail,
  keep: (draft: ComposeDraft, env: NodeJS.ProcessEnv) => Promise<void> = saveSentCopy,
  copyWaitMs = 2_000,
): Promise<{ ok: true } | ComposeFailure> {
  const sent = await send(draft.to, draft.subject, draft.body, undefined, mailboxAddress(draft.from), {
    cc: draft.cc,
    bcc: draft.bcc,
  })
  if (!sent.ok) return { ok: false, error: sent.error }
  const copy = keep(draft, env).catch(() => undefined)
  await Promise.race([copy, new Promise((resolve) => setTimeout(resolve, copyWaitMs))])
  return { ok: true }
}
