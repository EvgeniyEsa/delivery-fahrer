import nodemailer from "nodemailer"

import {
  hideSecret,
  prepareSubmission,
  type ComposeDraft,
  type ComposeFailure,
  type SubmissionSettings,
} from "./mailbox.ts"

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
    })
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Письмо не ушло."
    const safe = hideSecret(message, settings.authPass).trim()
    return { ok: false, error: safe || "Письмо не ушло." }
  }
}

export async function sendFromMailbox(
  draft: ComposeDraft,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ ok: true } | ComposeFailure> {
  const prepared = prepareSubmission(draft, env)
  if (!prepared.ok) return prepared
  return deliverViaSubmission(prepared.settings, draft)
}
