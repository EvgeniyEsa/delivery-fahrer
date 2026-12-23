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
import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"

import { loadOpenedLetter, markLetterSeen, markLetterStarred, moveToSpam, moveToTrash, unreadCounts, fetchLetterRaw } from "@/lib/mailbox-read"
import { sendComposeViaContabo } from "@/lib/mailbox-send"
import { gelesenDraft } from "@/lib/mail-gelesen"
import { letterAttachments, outgoingAttachments } from "@/lib/mail-attachments"
import { FINANCE_COOKIE, readFinanceGate } from "@/lib/finance-gate"
import { decodeAuszugBytes, parseAuszug } from "@/lib/finance-auszug"
import { saveAuszug } from "@/lib/finance-auszug-store"
import { expenseUploadKind } from "@/lib/printen-expense-file"
import { invoiceRowsFromImage } from "@/lib/printen-invoice-image"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import { bakeryReceiptParts, splitBakeryReceipt } from "@/lib/bakery-receipt-split"
import { receiptInvoiceNumber } from "@/lib/receipt-number"
import { applyInvoiceFacts, readEmbeddedInvoice } from "@/lib/receipt-invoice"
import { guessReceipt, receiptVat, uploadDay } from "@/lib/receipt-sort"
import { fillFromText } from "@/lib/fuel-fill"
import { saveReceipt } from "@/lib/receipt-store"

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
  const files = []
  for (const item of formData.getAll("attachment")) {
    if (!(item instanceof File) || item.size === 0) continue
    files.push({ name: item.name, type: item.type, bytes: new Uint8Array(await item.arrayBuffer()) })
  }
  const packed = outgoingAttachments(files)
  if (!packed.ok) return packed
  parsed.draft.attachments = packed.files
  return sendComposeViaContabo(parsed.draft)
}

export async function sendGelesen(
  _previous: MailSendState,
  formData: FormData,
): Promise<Exclude<MailSendState, null>> {
  const user = selectedMailbox(String(formData.get("box") ?? ""))
  const list = mailList(String(formData.get("folder") ?? ""))
  if (list !== "inbox") return { ok: false, error: "Знак можно отправить только на полученное письмо." }
  const denied = await allowMailbox(user, formData)
  if (denied) return denied
  const draft = gelesenDraft({
    from: user,
    to: String(formData.get("to") ?? ""),
    subject: String(formData.get("subject") ?? ""),
  })
  if (!draft.ok) return draft
  return sendComposeViaContabo(draft.draft)
}

export async function openLetterBody(input: { box: string; folder: string; uid: string }) {
  const user = selectedMailbox(input.box)
  const list = mailList(input.folder)
  const uid = mailUid(input.uid)
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (!uid || !mailboxActionAllowed(user, { office, printen })) return { ok: false as const, error: "Нет доступа." }
  return loadOpenedLetter(user, uid, process.env, list)
}

export async function loadLetterAttachments(input: { box: string; folder: string; uid: string }) {
  const user = selectedMailbox(input.box)
  const list = mailList(input.folder)
  const uid = mailUid(input.uid)
  const office = await hasOfficeSession()
  const printen = await hasPrintenSession()
  if (!uid || !mailboxActionAllowed(user, { office, printen })) return { ok: false as const, error: "Нет доступа." }
  const raw = await fetchLetterRaw(user, uid, process.env, list)
  if (!raw) return { ok: false as const, error: "Письмо не найдено." }
  return {
    ok: true as const,
    attachments: letterAttachments(raw).map((file) => ({
      index: file.index,
      filename: file.filename,
      contentType: file.contentType,
      size: file.bytes.byteLength,
    })),
  }
}

export async function saveMailAttachmentToFinance(input: {
  box: string
  folder: string
  uid: string
  index: number
  destination: "receipt" | "auszug"
}) {
  if (!(await hasOfficeSession())) return { ok: false as const, error: "Сначала войдите." }
  const token = (await cookies()).get(FINANCE_COOKIE)?.value
  if (!(await readFinanceGate(token, process.env.SESSION_SECRET ?? ""))) {
    return { ok: false as const, error: "Сначала откройте Finanzbericht паролем." }
  }
  const user = selectedMailbox(input.box)
  const list = mailList(input.folder)
  const uid = mailUid(input.uid)
  if (!uid || !mailboxActionAllowed(user, { office: true, printen: false })) {
    return { ok: false as const, error: "Нет доступа." }
  }
  const raw = await fetchLetterRaw(user, uid, process.env, list)
  const file = raw ? letterAttachments(raw)[input.index] : undefined
  if (!file) return { ok: false as const, error: "Вложение не найдено." }
  if (input.destination === "auszug") {
    const kind = expenseUploadKind(file.bytes)
    if (kind === "jpeg" || kind === "png" || kind === "heic") {
      return { ok: false as const, error: "Фото выписки не читается. Нужен CSV, текст или PDF." }
    }
    let text = ""
    try {
      text = kind === "pdf" ? (await invoiceRowsFromPdf(file.bytes)).join("\n") : decodeAuszugBytes(file.bytes)
    } catch {
      return { ok: false as const, error: "Выписка не прочитана." }
    }
    const lines = parseAuszug(text)
    if (lines.length === 0) return { ok: false as const, error: "В файле не вижу проводок Auszug." }
    const saved = await saveAuszug({ fileName: file.filename, lines, bytes: file.bytes })
    if (!saved.ok) return saved
    revalidatePath("/finance")
    return { ok: true as const, note: `Auszug записан, проводок: ${saved.added}. Сверка с чеками появится в Finanzbericht.` }
  }
  const kind = expenseUploadKind(file.bytes)
  if (!kind || kind === "heic") return { ok: false as const, error: "В Чеки можно положить PDF, JPEG или PNG." }
  let rows: string[] = []
  try {
    rows = kind === "pdf" ? await invoiceRowsFromPdf(file.bytes) : await invoiceRowsFromImage(file.bytes)
  } catch {
    rows = []
  }
  const guess = applyInvoiceFacts(guessReceipt(rows.join("\n")), kind === "pdf" ? await readEmbeddedInvoice(file.bytes) : null)
  if (!guess.sure || !guess.category || guess.amount == null) {
    return { ok: false as const, error: "Чек прочитан не полностью. Откройте Finanzbericht и подтвердите категорию и сумму." }
  }
  const split = splitBakeryReceipt(rows.join("\n"), guess.amount)
  const parts = split ? bakeryReceiptParts(split) : []
  const booked = parts.length > 0 ? parts : [{ category: guess.category, gross: guess.amount }]
  let added = 0
  let skipped = 0
  let existing = ""
  for (const part of booked) {
    const vat = receiptVat(part.gross, part.category)
    const fill = part.category === "fuel" ? fillFromText(rows.join("\n")) : { liters: null, price: null }
    const saved = await saveReceipt({
      receiptDate: guess.date,
      uploadedOn: uploadDay(),
      seller: guess.seller,
      category: part.category,
      gross: part.gross,
      net: vat.net,
      vat: vat.vat,
      rate: vat.rate,
      counted: vat.counted,
      fileName: file.filename,
      invoiceNumber: receiptInvoiceNumber(rows.join("\n"), file.filename),
      bytes: file.bytes,
      liters: fill.liters,
      price: fill.price,
    })
    if (!saved.ok) return saved
    added += saved.added
    skipped += saved.skipped
    if (saved.existing) {
      const number = saved.existing.invoiceNumber ? `, Rechnung ${saved.existing.invoiceNumber}` : ""
      existing = `${saved.existing.seller}, ${saved.existing.date}, ${saved.existing.gross.toFixed(2).replace(".", ",")} €${number}`
    }
  }
  revalidatePath("/finance")
  return {
    ok: true as const,
    note: added > 0 ? "Чек записан. Сверка с Auszug появится в Finanzbericht." : `Такой чек уже есть в книге: ${existing}.`,
  }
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
