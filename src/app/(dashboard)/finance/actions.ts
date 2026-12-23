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
import { FINANCE_FILE_MAX, FINANCE_ZIP_MAX_UPLOAD, isFinanceZip, unpackFinanceZip } from "@/lib/finance-zip"
import { invoiceRowsFromImage } from "@/lib/printen-invoice-image"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import { decodeAuszugBytes, matchedAuszugLineId, parseAuszug } from "@/lib/finance-auszug"
import { bankForColumn, columnForBank, detectFinanceBank, isFinanceColumn, type FinanceBank, type FinanceColumn } from "@/lib/finance-bank"
import { deleteAuszugFile, deleteAuszugYear, listAuszugLines, saveAuszug, setAuszugInvestment, setAuszugPrivate } from "@/lib/finance-auszug-store"
import { bakerySplitDisplay } from "@/lib/bakery-split-display"
import { bakeryReceiptParts, splitBakeryReceipt } from "@/lib/bakery-receipt-split"
import { receiptInvoiceNumber } from "@/lib/receipt-number"
import { applyInvoiceFacts, readEmbeddedInvoice } from "@/lib/receipt-invoice"
import { guessReceipt, isReceiptCategory, receiptRecordDate, receiptVat, uploadDay, type ReceiptCategory } from "@/lib/receipt-sort"
import { fillFromText } from "@/lib/fuel-fill"
import { deleteReceipt, saveReceipt } from "@/lib/receipt-store"
import { WICHTIGE_COOKIE, addVaultEntry, removeVaultEntry, updateVaultEntry } from "@/lib/wichtige"
import { WICHTIGE_COOKIE_SECONDS, readWichtigeGate, signWichtigeGate } from "@/lib/wichtige-gate"
import { listVaultEntries, saveVaultEntries } from "@/lib/wichtige-store"
import { randomUUID } from "node:crypto"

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
    path: "/",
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
    path: "/",
    maxAge: FINANCE_COOKIE_SECONDS,
  })
  return { ok: true as const }
}

export type ReceiptReadItem = {
  entry: string
  fileName: string
  category: ReceiptCategory | null
  sure: boolean
  seller: string
  amount: number | null
  date: string | null
  invoiceNumber: string
  broetliAmount: number | null
  printenAmount: number | null
  note: string
}

export type ReceiptReadState =
  | ({ ok: true } & ReceiptReadItem & { entries: ReceiptReadItem[] })
  | { ok: false; error: string }
  | null

export type ReceiptDuplicateRef = { id: string; seller: string; date: string; gross: number; category: string; invoiceNumber?: string }
export type ReceiptSaveState =
  | { ok: true; added: number; skipped: number; existing?: ReceiptDuplicateRef; auszugLineId?: string }
  | { ok: false; error: string }
  | null

export type AuszugUploadState =
  | { ok: true; added: number; replaced?: Array<{ months: string[]; previousName: string; replacedAt: string }> }
  | { ok: false; error: string }
  | null
export type AuszugReadState =
  | { ok: true; bank: FinanceBank | null; column: FinanceColumn | null; fileName: string; count: number }
  | { ok: false; error: string }
  | null

export async function readFinanceReceipt(_previous: ReceiptReadState, formData: FormData): Promise<ReceiptReadState> {
  try {
    if (!(await financeOpen())) return { ok: false, error: "Нет доступа." }
    const file = formData.get("receipt")
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Выберите PDF, JPEG, PNG или ZIP." }
    const bytes = new Uint8Array(await file.arrayBuffer())
    const uploads = receiptUploads(file.name, bytes)
    if (!uploads.ok) return uploads
    const entries: ReceiptReadItem[] = []
    for (const upload of uploads.files) {
      const read = await readReceiptBytes(upload.name, upload.bytes)
      if (!read.ok) return read
      entries.push(read.item)
    }
    const first = entries[0]
    if (!first) return { ok: false, error: "Выберите PDF, JPEG, PNG или ZIP." }
    return { ok: true, ...first, entries }
  } catch {
    return { ok: false, error: "Чек не прочитан. Выберите файл ещё раз и нажмите «Прочитать»." }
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
  const statedNumber = String(formData.get("invoiceNumber") ?? "").trim() || receiptInvoiceNumber("", uploaded instanceof File ? uploaded.name : "")
  if (!(uploaded instanceof File) || uploaded.size === 0) return { ok: false, error: "Файл чека не приложен. Загрузите его ещё раз." }
  const packed = new Uint8Array(await uploaded.arrayBuffer())
  const uploads = receiptUploads(uploaded.name, packed)
  if (!uploads.ok) return uploads
  const entry = String(formData.get("entry") ?? "")
  const chosen = uploads.files.find((file) => file.name === entry) ?? (uploads.files.length === 1 ? uploads.files[0] : null)
  if (!chosen) return { ok: false, error: "Файл чека не приложен. Загрузите его ещё раз." }
  const bytes = chosen.bytes
  const kind = expenseUploadKind(bytes)
  if (!kind || kind === "heic") return { ok: false, error: "Нужен PDF, JPEG или PNG." }
  const vat = receiptVat(gross, category)
  let fill = { liters: null as number | null, price: null as number | null }
  if (category === "fuel") {
    try {
      const rows = kind === "pdf" ? await invoiceRowsFromPdf(bytes) : await invoiceRowsFromImage(bytes)
      fill = fillFromText(rows.join("\n"))
    } catch {
      fill = { liters: null, price: null }
    }
  }
  const split = await splitUploadedReceipt(bytes, kind, gross)
  if (split && split.length > 1) {
    let added = 0
    let skipped = 0
    let existing: ReceiptDuplicateRef | undefined
    for (const part of split) {
      const partVat = receiptVat(part.gross, part.category)
      const saved = await saveReceipt({
        receiptDate: record.recognized ? record.date : null,
        uploadedOn: record.date,
        seller,
        category: part.category,
        gross: part.gross,
        net: partVat.net,
        vat: partVat.vat,
        rate: partVat.rate,
        counted: partVat.counted,
        fileName: chosen.name.slice(0, 120),
        invoiceNumber: statedNumber,
        bytes,
        liters: null,
        price: null,
      })
      if (!saved.ok) return saved
      added += saved.added
      skipped += saved.skipped
      if (saved.existing) existing = saved.existing
    }
    revalidatePath("/finance")
    const auszugLineId = added > 0 ? await auszugLineForReceipt(split.map((part) => ({ date: record.date, dateRecognized: record.recognized, gross: part.gross, seller }))) : ""
    return { ok: true, added, skipped, existing, auszugLineId }
  }
  const only = split?.[0]
  const savedCategory = only?.category ?? category
  const savedGross = only?.gross ?? gross
  const savedVat = receiptVat(savedGross, savedCategory)
  const saved = await saveReceipt({
    receiptDate: record.recognized ? record.date : null,
    uploadedOn: record.date,
    seller,
    category: savedCategory,
    gross: savedGross,
    net: savedVat.net,
    vat: savedVat.vat,
    rate: savedVat.rate,
    counted: savedVat.counted,
    fileName: chosen.name.slice(0, 120),
    invoiceNumber: statedNumber,
    bytes,
    liters: fill.liters,
    price: fill.price,
  })
  if (!saved.ok) return saved
  revalidatePath("/finance")
  const auszugLineId = saved.added > 0 ? await auszugLineForReceipt([{ date: record.date, dateRecognized: record.recognized, gross: savedGross, seller }]) : ""
  return { ...saved, auszugLineId }
}

async function auszugLineForReceipt(receipts: Array<{ date: string; dateRecognized: boolean; gross: number; seller: string }>) {
  const lines = await listAuszugLines()
  return matchedAuszugLineId(
    lines,
    receipts.map((receipt, index) => ({ id: `saved-${index + 1}`, ...receipt })),
  )
}

async function splitUploadedReceipt(bytes: Uint8Array, kind: string, total: number) {
  let rows: string[] = []
  try {
    rows = kind === "pdf" ? await invoiceRowsFromPdf(bytes) : await invoiceRowsFromImage(bytes)
  } catch {
    return null
  }
  const split = splitBakeryReceipt(rows.join("\n"), total)
  return split ? bakeryReceiptParts(split) : null
}

export async function readFinanceAuszug(_previous: AuszugReadState, formData: FormData): Promise<AuszugReadState> {
  const parsed = await readAuszugUploads(formData)
  if (!parsed.ok) return parsed
  const banks = parsed.files.map((file) => detectFinanceBank(file.text, file.file.name))
  const known = banks.filter((bank) => bank != null)
  const columns = [...new Set(known.map((bank) => columnForBank(bank)))]
  if (columns.length > 1) return { ok: false, error: "Эти файлы из разных банков. Загрузите их в свои колонки." }
  const bank = known[0] ?? null
  return {
    ok: true,
    bank,
    column: bank ? columnForBank(bank) : null,
    fileName: parsed.files.map((file) => file.file.name).join(", "),
    count: parsed.files.reduce((sum, file) => sum + file.lines.length, 0),
  }
}

export async function confirmFinanceAuszug(_previous: AuszugUploadState, formData: FormData): Promise<AuszugUploadState> {
  const parsed = await readAuszugUploads(formData)
  if (!parsed.ok) return parsed
  const chosen = String(formData.get("column") ?? "")
  if (!isFinanceColumn(chosen)) return { ok: false, error: "Выберите колонку." }
  let added = 0
  const replaced: Array<{ months: string[]; previousName: string; replacedAt: string }> = []
  for (const item of parsed.files) {
    const detected = detectFinanceBank(item.text, item.file.name)
    if (detected && columnForBank(detected) !== chosen) return { ok: false, error: "Этот файл не для этой колонки." }
    const bank = detected ?? bankForColumn(chosen)
    const saved = await saveAuszug({
      fileName: item.file.name,
      lines: item.lines,
      bytes: item.bytes,
      bank,
      column: chosen,
    })
    if (!saved.ok) return saved
    added += saved.added
    replaced.push(...(saved.replaced ?? []).map((row) => ({ months: row.months, previousName: row.previousName, replacedAt: row.replacedAt })))
  }
  revalidatePath("/finance")
  return { ok: true, added, replaced }
}

export async function uploadFinanceAuszug(_previous: AuszugUploadState, formData: FormData): Promise<AuszugUploadState> {
  return confirmFinanceAuszug(_previous, formData)
}

async function readAuszugUploads(formData: FormData) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const files = formData.getAll("auszug").filter((file): file is File => file instanceof File && file.size > 0)
  if (files.length === 0) return { ok: false as const, error: "Выберите CSV, текст, PDF или ZIP выписки." }
  const parsed = []
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (isFinanceZip(bytes) || file.name.toLowerCase().endsWith(".zip")) {
      if (file.size > FINANCE_ZIP_MAX_UPLOAD) return { ok: false as const, error: "ZIP больше 32 МБ." }
      const unpacked = unpackFinanceZip(bytes, "auszug")
      if (!unpacked.ok) return unpacked
      for (const inner of unpacked.files) {
        const one = await readAuszugBytes(inner.name, inner.bytes)
        if (!one.ok) return one
        parsed.push(one)
      }
      continue
    }
    const one = await readAuszugFile(file)
    if (!one.ok) return one
    parsed.push(one)
  }
  return { ok: true as const, files: parsed }
}

async function readAuszugFile(file: File) {
  if (file.size > FINANCE_FILE_MAX) return { ok: false as const, error: "Файл больше 8 МБ." }
  const bytes = new Uint8Array(await file.arrayBuffer())
  return readAuszugBytes(file.name, bytes, file)
}

async function readAuszugBytes(name: string, bytes: Uint8Array, file: { name: string } = { name }) {
  if (bytes.byteLength > FINANCE_FILE_MAX) return { ok: false as const, error: "Файл больше 8 МБ." }
  const kind = expenseUploadKind(bytes)
  if (kind === "jpeg" || kind === "png" || kind === "heic") {
    return { ok: false as const, error: "Фото выписки не читается. Нужен CSV, текст или PDF с текстом." }
  }
  let text = ""
  try {
    text = kind === "pdf" ? (await invoiceRowsFromPdf(bytes)).join("\n") : decodeAuszugBytes(bytes)
  } catch {
    return { ok: false as const, error: "PDF выписки не прочитан. Выгрузите CSV из банка." }
  }
  const lines = parseAuszug(text)
  if (lines.length === 0) {
    return { ok: false as const, error: "В файле не вижу проводок. Нужны дата и сумма в CSV или в текстовом PDF." }
  }
  return { ok: true as const, file, bytes, text, lines }
}

export async function deleteFinanceReceipt(id: string) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const saved = await deleteReceipt(id)
  if (saved.ok) revalidatePath("/finance")
  return saved
}

export async function deleteFinanceAuszugYear(year: number, column?: "lieferung" | "garten" | "printen") {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const saved = await deleteAuszugYear(year, column)
  if (saved.ok) revalidatePath("/finance")
  return saved
}

export async function deleteFinanceAuszugFile(id: string) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const saved = await deleteAuszugFile(id)
  if (saved.ok) revalidatePath("/finance")
  return saved
}

export async function setFinanceAuszugPrivate(id: string, value: boolean) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const saved = await setAuszugPrivate(id, value)
  if (saved.ok) revalidatePath("/finance")
  return saved
}

export async function setFinanceAuszugInvestment(id: string, value: boolean) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const saved = await setAuszugInvestment(id, value)
  if (saved.ok) revalidatePath("/finance")
  return saved
}

function receiptUploads(name: string, bytes: Uint8Array) {
  if (isFinanceZip(bytes) || name.toLowerCase().endsWith(".zip")) {
    if (bytes.byteLength > FINANCE_ZIP_MAX_UPLOAD) return { ok: false as const, error: "ZIP больше 32 МБ." }
    return unpackFinanceZip(bytes, "receipt")
  }
  if (bytes.byteLength > FINANCE_FILE_MAX) return { ok: false as const, error: "Файл больше 8 МБ." }
  return { ok: true as const, files: [{ name, bytes }] }
}

async function readReceiptBytes(name: string, bytes: Uint8Array) {
  const kind = expenseUploadKind(bytes)
  if (kind === "heic") return { ok: false as const, error: "Фото iPhone в HEIC. Сохраните его как JPEG." }
  if (!kind) return { ok: false as const, error: "Нужен PDF, JPEG или PNG." }
  let rows: string[] = []
  try {
    rows = kind === "pdf" ? await invoiceRowsFromPdf(bytes) : await invoiceRowsFromImage(bytes)
  } catch {
    rows = []
  }
  const guess = applyInvoiceFacts(
    guessReceipt(rows.join("\n")),
    kind === "pdf" ? await readEmbeddedInvoice(bytes) : null,
  )
  const invoiceNumber = receiptInvoiceNumber(rows.join("\n"), name)
  const split = splitBakeryReceipt(rows.join("\n"), guess.amount)
  const parts = split ? bakeryReceiptParts(split) : []
  const shown = bakerySplitDisplay(parts)
  if (parts.length > 1) {
    return {
      ok: true as const,
      item: {
        entry: name,
        fileName: name.slice(0, 120),
        category: parts[0].category,
        sure: true,
        seller: guess.seller,
        amount: guess.amount ?? roundSplitTotal(parts),
        date: guess.date,
        invoiceNumber,
        broetliAmount: shown?.broetli ?? null,
        printenAmount: shown?.printen ?? null,
        note: splitNote(parts),
      },
      parts,
    }
  }
  const only = parts[0]
  return {
    ok: true as const,
    item: {
      entry: name,
      fileName: name.slice(0, 120),
      category: only?.category ?? guess.category,
      sure: only ? true : guess.sure,
      seller: guess.seller,
      amount: only?.gross ?? guess.amount,
      date: guess.date,
      invoiceNumber,
      broetliAmount: shown?.broetli ?? null,
      printenAmount: shown?.printen ?? null,
      note: only ? splitNote(parts) : guessNote(guess),
    },
  }
}

function roundSplitTotal(parts: Array<{ gross: number }>) {
  return Math.round(parts.reduce((total, part) => total + part.gross, 0) * 100) / 100
}

function splitNote(parts: Array<{ category: ReceiptCategory; gross: number }>) {
  const labels: Record<string, string> = { broetli: "Brötli", printen: "Printen", verpackung: "коробки" }
  return `Счёт разделён: ${parts.map((part) => `${labels[part.category] ?? part.category} ${part.gross.toFixed(2).replace(".", ",")} €`).join(", ")}.`
}

async function financeOpen() {
  const token = (await cookies()).get(FINANCE_COOKIE)?.value
  return readFinanceGate(token, process.env.SESSION_SECRET ?? "")
}

function guessNote(guess: {
  sure: boolean
  category: ReceiptCategory | null
  seller: string
  amount: number | null
}) {
  if (!guess.sure || !guess.category) {
    return guess.amount == null && !guess.seller
      ? "Текст чека не прочитан. Выберите категорию и сумму сами."
      : "По чеку категорию уверенно не выбрать. Укажите её сами."
  }
  const labels: Record<ReceiptCategory, string> = {
    fuel: "бензин",
    ads: "реклама",
    broetli: "Brötli",
    printen: "Printen",
    lizenz: "лицензия",
    versand: "доставка",
    verpackung: "упаковка",
    gebuehr: "комиссия Amazon",
    werbung: "реклама Amazon",
    garten: "Gartenarbeit",
    other: "прочее",
  }
  return `Похоже на ${labels[guess.category]}. Можно подтвердить или выбрать другую категорию.`
}

export async function lockFinanceReport() {
  const jar = await cookies()
  jar.set(FINANCE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  })
  jar.set(WICHTIGE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  })
}

export async function openWichtige(_previous: { error: string } | null, formData: FormData) {
  if (!(await financeOpen())) return { error: "Zuerst Finanzbericht öffnen." }
  const password = String(formData.get("password") ?? "")
  const { salt, hash } = financeGateConfig()
  const secret = process.env.SESSION_SECRET ?? ""
  if (!financeReportPasswordOk(password, salt, hash)) return { error: "Falsches Passwort." }
  const token = await signWichtigeGate(secret)
  if (!token) return { error: "Falsches Passwort." }
  const jar = await cookies()
  jar.set(WICHTIGE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: WICHTIGE_COOKIE_SECONDS,
  })
  redirect("/finance/wichtige")
}

export async function saveWichtigeEntry(_previous: { error: string } | null, formData: FormData) {
  const secret = await requireWichtigeSecret()
  if (!secret) return { error: "Wichtige ist geschlossen." }
  const id = String(formData.get("id") ?? "").trim() || randomUUID()
  const service = String(formData.get("service") ?? "")
  const login = String(formData.get("login") ?? "")
  const password = String(formData.get("password") ?? "")
  const note = String(formData.get("note") ?? "")
  const rows = await listVaultEntries(secret)
  const next = rows.some((row) => row.id === id)
    ? updateVaultEntry(rows, id, { service, login, password, note })
    : addVaultEntry(rows, { id, service, login, password, note })
  if (next === rows && !rows.some((row) => row.id === id)) return { error: "Dienst fehlt." }
  const saved = await saveVaultEntries(next, secret)
  if (!saved) return { error: "Passwort konnte nicht gespeichert werden." }
  revalidatePath("/finance/wichtige")
  return { error: "" }
}

export async function deleteWichtigeEntry(formData: FormData) {
  const secret = await requireWichtigeSecret()
  if (!secret) return
  const id = String(formData.get("id") ?? "").trim()
  if (!id) return
  const rows = await listVaultEntries(secret)
  await saveVaultEntries(removeVaultEntry(rows, id), secret)
  revalidatePath("/finance/wichtige")
}

async function requireWichtigeSecret() {
  if (!(await financeOpen())) return ""
  const secret = process.env.SESSION_SECRET ?? ""
  const token = (await cookies()).get(WICHTIGE_COOKIE)?.value
  if (!(await readWichtigeGate(token, secret))) return ""
  return secret
}
