"use server"

import { redirect } from "next/navigation"

import { hasOfficeSession, requireOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"
import {
  MAILBOX_USERS,
  mailboxActionAllowed,
  mailboxTabHref,
  mailList,
  mailUid,
  parseCompose,
  safeMailBack,
  selectedMailbox,
  type ComposeFailure,
  type MailboxUser,
} from "@/lib/mailbox"
import { iconBadgeCount } from "@/lib/mail-icon-badge"
import { draftGermanReply } from "@/lib/mail-draft"
import { grokLanguage, recordedClip, transcribeWithGrok } from "@/lib/mail-grok"
import { translateToRussian } from "@/lib/mail-translate"
import { markLetterSeen, markLetterStarred, moveToSpam, moveToTrash, unreadCounts } from "@/lib/mailbox-read"
import { sendComposeViaContabo } from "@/lib/mailbox-send"

export type MailSendState = { ok: true } | ComposeFailure | null

export async function mailMenuUnread(): Promise<number | null> {
  if (!(await hasOfficeSession())) return null
  const counts = await unreadCounts()
  return iconBadgeCount(MAILBOX_USERS.map((name) => counts[name]))
}

async function allowMailbox(user: MailboxUser, formData: FormData): Promise<ComposeFailure | null> {
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (mailboxActionAllowed(user, { office, printen })) return null
  if (printen) return { ok: false, error: "С этой страницы можно отправить только с ящика Тараса." }
  if (safeMailBack(String(formData.get("back") ?? ""))) redirect("/printen")
  await requireOfficeSession()
  return { ok: false, error: "Сначала войдите." }
}

function backOrTab(formData: FormData, user: MailboxUser, list: ReturnType<typeof mailList>): string {
  return safeMailBack(String(formData.get("back") ?? "")) ?? mailboxTabHref(user, list)
}

export async function markStarred(formData: FormData): Promise<boolean> {
  const user = selectedMailbox(String(formData.get("box") ?? ""))
  const list = mailList(String(formData.get("folder") ?? ""))
  const uid = mailUid(String(formData.get("uid") ?? ""))
  if (!uid) return false
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (!mailboxActionAllowed(user, { office, printen })) return false
  return markLetterStarred(user, uid, String(formData.get("starred") ?? "") === "1", process.env, list)
}

export async function translateLetter(input: { subject: string; body: string }) {
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (!office && !printen) return { ok: false as const, error: "Сначала войдите." }
  const subject = String(input?.subject ?? "").slice(0, 500)
  const body = String(input?.body ?? "").slice(0, 20_000)
  if (!subject.trim() && !body.trim()) return { ok: false as const, error: "В письме нет текста." }
  const [subjectRu, bodyRu] = await Promise.all([
    subject.trim() ? translateToRussian(subject) : Promise.resolve(""),
    body.trim() ? translateToRussian(body) : Promise.resolve(""),
  ])
  if ((subject.trim() && !subjectRu) || (body.trim() && !bodyRu)) {
    return { ok: false as const, error: "Не удалось перевести." }
  }
  return { ok: true as const, subject: subjectRu || subject, body: bodyRu || body }
}

export async function draftReply(input: { letter: string; instruction: string }) {
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (!office && !printen) return { ok: false as const, error: "Сначала войдите." }
  return draftGermanReply({
    letter: String(input?.letter ?? ""),
    instruction: String(input?.instruction ?? ""),
    apiKey: process.env.XAI_API_KEY ?? "",
  })
}

export async function transcribeDictation(formData: FormData) {
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (!office && !printen) return { ok: false as const, error: "Сначала войдите." }
  const audio = formData.get("audio")
  if (!(audio instanceof File)) return { ok: false as const, error: "Запись пустая. Скажите фразу ещё раз." }
  const clip = recordedClip(audio.size, audio.type)
  if (!clip.ok) return clip
  const bytes = new Uint8Array(await audio.arrayBuffer())
  return transcribeWithGrok({
    audio: bytes,
    filename: clip.name,
    mime: clip.mime || audio.type || "audio/webm",
    language: grokLanguage(String(formData.get("language") ?? "")),
    apiKey: process.env.XAI_API_KEY ?? "",
  })
}

export async function markSeen(formData: FormData): Promise<void> {
  const user = selectedMailbox(String(formData.get("box") ?? ""))
  const list = mailList(String(formData.get("folder") ?? ""))
  const uid = mailUid(String(formData.get("uid") ?? ""))
  if (!uid) return
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (!mailboxActionAllowed(user, { office, printen })) return
  await markLetterSeen(user, uid, process.env, list)
}

export async function sendMailboxLetter(
  _previous: MailSendState,
  formData: FormData,
): Promise<Exclude<MailSendState, null>> {
  const parsed = parseCompose({
    from: String(formData.get("from") ?? ""),
    to: String(formData.get("to") ?? ""),
    cc: String(formData.get("cc") ?? ""),
    bcc: String(formData.get("bcc") ?? ""),
    subject: String(formData.get("subject") ?? ""),
    body: String(formData.get("body") ?? ""),
  })
  if (!parsed.ok) return parsed
  const denied = await allowMailbox(parsed.draft.from, formData)
  if (denied) return denied
  return sendComposeViaContabo(parsed.draft)
}

export async function markSpam(
  _previous: ComposeFailure | null,
  formData: FormData,
): Promise<ComposeFailure | null> {
  const user = selectedMailbox(String(formData.get("box") ?? ""))
  const list = mailList(String(formData.get("folder") ?? ""))
  const denied = await allowMailbox(user, formData)
  if (denied) return denied
  const uid = mailUid(String(formData.get("uid") ?? ""))
  if (!uid) return { ok: false, error: "Письмо не найдено." }
  const moved = await moveToSpam(user, uid, process.env, list)
  if (!moved.ok) return moved
  redirect(backOrTab(formData, user, list))
}

export async function markDeleted(
  _previous: ComposeFailure | null,
  formData: FormData,
): Promise<ComposeFailure | null> {
  const user = selectedMailbox(String(formData.get("box") ?? ""))
  const list = mailList(String(formData.get("folder") ?? ""))
  const denied = await allowMailbox(user, formData)
  if (denied) return denied
  const uid = mailUid(String(formData.get("uid") ?? ""))
  if (!uid) return { ok: false, error: "Письмо не найдено." }
  const moved = await moveToTrash(user, uid, process.env, list)
  if (!moved.ok) return moved
  redirect(backOrTab(formData, user, list))
}
