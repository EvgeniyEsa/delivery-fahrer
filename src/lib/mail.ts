import nodemailer from "nodemailer"

import type { MailFile } from "./mail-attachments.ts"
import { mailCopyFields } from "./mailbox.ts"

export type OutboundMailFile = MailFile

export const MAILBOX_MISSING = "Почтовый ящик для рассылки ещё не подключён."

export function outboundMailReady() {
  const host = process.env.SMTP_HOST?.trim()
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASSWORD
  const port = Number(process.env.SMTP_PORT || "465")
  return Boolean(host && user && pass && Number.isInteger(port))
}

export async function sendTextMail(
  to: string,
  subject: string,
  text: string,
  html?: string,
  fromAddress?: string,
  copies?: { cc?: string[]; bcc?: string[] },
  attachments: OutboundMailFile[] = [],
) {
  const host = process.env.SMTP_HOST?.trim()
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASSWORD
  const from = fromAddress?.trim() || process.env.SMTP_FROM?.trim() || "Brötli <info@broetli.com>"
  const port = Number(process.env.SMTP_PORT || "465")
  if (!host || !user || !pass || !Number.isInteger(port)) {
    return { ok: false as const, error: MAILBOX_MISSING }
  }

  if (user === "api_token" || host === "smtp.mx.cloudflare.net") {
    return sendViaCloudflare(pass, from, to, subject, text, html, copies, attachments)
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 15_000,
  })
  try {
    await transport.sendMail({
      from,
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
    return { ok: false as const, error: message }
  }
}

const CLOUDFLARE_WAIT_MS = 12_000
let cloudflareAccountId = ""

function cloudflareFrom(from: string) {
  const named = from.match(/^(.*)<([^>]+)>$/)
  if (!named) return from.trim()
  const name = named[1].trim().replace(/^"|"$/g, "")
  const address = named[2].trim()
  return name ? { address, name } : address
}

async function sendViaCloudflare(
  token: string,
  from: string,
  to: string,
  subject: string,
  text: string,
  html?: string,
  copies?: { cc?: string[]; bcc?: string[] },
  attachments: OutboundMailFile[] = [],
) {
  const headers = { Authorization: `Bearer ${token}` }
  const sender = cloudflareFrom(from)
  let accountId = cloudflareAccountId
  try {
    if (!accountId) {
      const listed = await fetch("https://api.cloudflare.com/client/v4/accounts?per_page=1", {
        headers,
        signal: AbortSignal.timeout(CLOUDFLARE_WAIT_MS),
      })
      const body = (await listed.json()) as { result?: Array<{ id?: string }>; errors?: Array<{ message?: string }> }
      accountId = body.result?.find((item) => item.id)?.id ?? ""
      if (!accountId) return { ok: false as const, error: body.errors?.[0]?.message || "Не удалось открыть аккаунт Cloudflare." }
      cloudflareAccountId = accountId
    }
  } catch {
    return { ok: false as const, error: "Cloudflare не ответил." }
  }

  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        to,
        from: sender,
        subject,
        text,
        ...(html ? { html } : {}),
        ...mailCopyFields(copies),
        ...(attachments.length > 0
          ? {
              attachments: attachments.map((file) => ({
                content: Buffer.from(file.bytes).toString("base64"),
                filename: file.filename,
                type: file.contentType,
                disposition: "attachment",
              })),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(CLOUDFLARE_WAIT_MS),
    })
    const body = (await response.json()) as { success?: boolean; errors?: Array<{ message?: string }> }
    if (!body.success) return { ok: false as const, error: body.errors?.[0]?.message || "Письмо не ушло." }
    return { ok: true as const }
  } catch {
    return { ok: false as const, error: "Cloudflare не ответил." }
  }
}
