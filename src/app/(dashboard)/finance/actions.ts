"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import type { AuthenticationResponseJSON } from "@simplewebauthn/server"

import {
  FINANCE_COOKIE,
  FINANCE_COOKIE_SECONDS,
  financeGateConfig,
  financeReportPasswordOk,
  readFinanceGate,
  signFinanceGate,
} from "@/lib/finance-gate"
import { financeUnlockFromFingerprint } from "@/lib/finance-fingerprint"
import { officeFingerprintLogin, officeFingerprintOptions } from "@/lib/office-webauthn"
import { readOfficeAuth } from "@/lib/office-store"
import { expenseUploadKind } from "@/lib/printen-expense-file"
import { invoiceRowsFromImage } from "@/lib/printen-invoice-image"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import { guessReceipt, isReceiptCategory, receiptRecordDate, receiptVat, uploadDay } from "@/lib/receipt-sort"
import { saveReceipt } from "@/lib/receipt-store"

export async function openFinanceReport(_previous: { error: string } | null, formData: FormData) {
  const password = String(formData.get("password") ?? "")
  const { salt, hash } = financeGateConfig()
  const secret = process.env.SESSION_SECRET ?? ""
  if (!financeReportPasswordOk(password, salt, hash)) return { error: "Falsches Passwort." }
  const token = await signFinanceGate(secret)
  if (!token) return { error: "Falsches Passwort." }
  const jar = await cookies()
  jar.set(FINANCE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/finance",
    maxAge: FINANCE_COOKIE_SECONDS,
  })
  redirect("/finance")
}

export async function beginFinanceFingerprint() {
  const record = await readOfficeAuth()
  if (!record || record.passkeys.length === 0) {
    return { ok: false as const, error: "Fingerabdruck ist noch nicht eingerichtet." }
  }
  const started = await officeFingerprintOptions(record)
  if (!started.ok) return { ok: false as const, error: "Fingerabdruck ist gerade nicht bereit." }
  return started
}

export async function finishFinanceFingerprint(response: AuthenticationResponseJSON) {
  const verified = await officeFingerprintLogin(response)
  if (!financeUnlockFromFingerprint(verified.ok)) {
    return { ok: false as const, error: "Fingerabdruck nicht bestätigt." }
  }
  const token = await signFinanceGate(process.env.SESSION_SECRET ?? "")
  if (!token) return { ok: false as const, error: "Fingerabdruck nicht bestätigt." }
  const jar = await cookies()
  jar.set(FINANCE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/finance",
    maxAge: FINANCE_COOKIE_SECONDS,
  })
  return { ok: true as const }
}

export type ReceiptReadState =
  | {
      ok: true
      fileName: string
      category: "fuel" | "ads" | "printen" | "other" | null
      sure: boolean
      seller: string
      amount: number | null
      date: string | null
      note: string
    }
  | { ok: false; error: string }
  | null

export type ReceiptSaveState = { ok: true; added: number; skipped: number } | { ok: false; error: string } | null

export async function readFinanceReceipt(_previous: ReceiptReadState, formData: FormData): Promise<ReceiptReadState> {
  if (!(await financeOpen())) return { ok: false, error: "Нет доступа." }
  const file = formData.get("receipt")
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Выберите PDF, JPEG или PNG." }
  if (file.size > 8 * 1024 * 1024) return { ok: false, error: "Файл больше 8 МБ." }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = expenseUploadKind(bytes)
  if (kind === "heic") return { ok: false, error: "Фото iPhone в HEIC. Сохраните его как JPEG." }
  if (!kind) return { ok: false, error: "Нужен PDF, JPEG или PNG." }
  let rows: string[] = []
  try {
    rows = kind === "pdf" ? await invoiceRowsFromPdf(bytes) : await invoiceRowsFromImage(bytes)
  } catch {
    rows = []
  }
  const guess = guessReceipt(rows.join("\n"))
  return {
    ok: true,
    fileName: file.name.slice(0, 120),
    category: guess.category,
    sure: guess.sure,
    seller: guess.seller,
    amount: guess.amount,
    date: guess.date,
    note: guessNote(guess),
  }
}

export async function saveFinanceReceipt(_previous: ReceiptSaveState, formData: FormData): Promise<ReceiptSaveState> {
  if (!(await financeOpen())) return { ok: false, error: "Нет доступа." }
  const category = String(formData.get("category") ?? "")
  if (!isReceiptCategory(category)) return { ok: false, error: "Выберите категорию." }
  const record = receiptRecordDate(formData.get("dateRecognized") === "1" ? String(formData.get("date") ?? "") : null, uploadDay())
  const gross = Math.round(Number(String(formData.get("amount") ?? "").replace(",", ".")) * 100) / 100
  if (!Number.isFinite(gross) || gross <= 0 || gross > 100000) return { ok: false, error: "Укажите сумму чека." }
  const seller = String(formData.get("seller") ?? "").trim().slice(0, 80)
  const uploaded = formData.get("receipt")
  if (!(uploaded instanceof File) || uploaded.size === 0) return { ok: false, error: "Файл чека не приложен. Загрузите его ещё раз." }
  const bytes = new Uint8Array(await uploaded.arrayBuffer())
  const kind = expenseUploadKind(bytes)
  if (!kind || kind === "heic") return { ok: false, error: "Нужен PDF, JPEG или PNG." }
  const vat = receiptVat(gross, category)
  const saved = await saveReceipt({
    receiptDate: record.recognized ? record.date : null,
    uploadedOn: record.date,
    seller,
    category,
    gross,
    net: vat.net,
    vat: vat.vat,
    rate: vat.rate,
    counted: vat.counted,
    fileName: uploaded.name.slice(0, 120),
    bytes,
  })
  if (!saved.ok) return saved
  revalidatePath("/finance")
  return saved
}

async function financeOpen() {
  const token = (await cookies()).get(FINANCE_COOKIE)?.value
  return readFinanceGate(token, process.env.SESSION_SECRET ?? "")
}

function guessNote(guess: {
  sure: boolean
  category: "fuel" | "ads" | "printen" | "other" | null
  seller: string
  amount: number | null
}) {
  if (!guess.sure || !guess.category) {
    return guess.amount == null && !guess.seller
      ? "Текст чека не прочитан. Выберите категорию и сумму сами."
      : "По чеку категорию уверенно не выбрать. Укажите её сами."
  }
  const labels = { fuel: "бензин", ads: "реклама", printen: "Printen", other: "прочее" }
  return `Похоже на ${labels[guess.category]}. Можно подтвердить или выбрать другую категорию.`
}

export async function lockFinanceReport() {
  const jar = await cookies()
  jar.set(FINANCE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/finance",
    maxAge: 0,
  })
}
