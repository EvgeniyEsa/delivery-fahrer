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
import { FINANCE_FILE_MAX, FINANCE_ZIP_MAX_UPLOAD, financeZipTooBigError, isFinanceZip, listFinanceZip, readFinanceZipFile, unpackFinanceZip } from "@/lib/finance-zip"
import { beginFinanceZipUpload, readFinanceZipUpload, storeFinanceHeldReceipt, storeFinanceZipUpload, writeFinanceZipChunk } from "@/lib/finance-zip-upload"
import {
  dropFinanceUpload,
  financeUploadHoldFromRead,
  readFinanceUploadBook,
  rememberFinanceUpload,
  writeFinanceUploadBook,
} from "@/lib/finance-upload-hold"
import { invoiceReadFromImage, invoiceRowsFromImage } from "@/lib/printen-invoice-image"
import { receiptPhotoUnclear } from "@/lib/receipt-photo-blur"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import { auszugReceiptFitsLine, decodeAuszugBytes, isAuszugCategory, isFinanceAuszugTable, matchAuszug, matchedAuszugLineId, matchedAuszugLineIdForReceipt, parseAuszug } from "@/lib/finance-auszug"
import { applyManualAuszugLinks } from "@/lib/auszug-receipt-link"
import { listAuszugReceiptLinks } from "@/lib/auszug-receipt-link-store"
import { matchedReceiptFileIds, receiptZipPendingFiles } from "@/lib/receipt-zip-skip"
import { expandBakeryReceipts } from "@/lib/receipt-split-store"
import { bankForColumn, columnForBank, detectFinanceBank, isFinanceColumn, type FinanceBank, type FinanceColumn } from "@/lib/finance-bank"
import { deleteAuszugFile, deleteAuszugYear, listAuszugLines, saveAuszug, setAuszugCategory, setAuszugInvestment, setAuszugPrivate } from "@/lib/finance-auszug-store"
import { getOrders } from "@/lib/amazon-sp-api"
import { financeAmazonResult } from "@/lib/finance-amazon"
import { AMAZON_ORDERS_CACHE_NOTE } from "@/lib/amazon-sp-order-view"
import { bakerySplitDisplay } from "@/lib/bakery-split-display"
import { bakeryReceiptParts, splitBakeryReceipt } from "@/lib/bakery-receipt-split"
import { receiptInvoiceNumber } from "@/lib/receipt-number"
import { applyInvoiceFacts, readEmbeddedInvoice } from "@/lib/receipt-invoice"
import { guessReceipt, isReceiptCategory, isReceiptVatRate, receiptRecordDate, receiptVat, uploadDay, type ReceiptCategory } from "@/lib/receipt-sort"
import { fillFromText } from "@/lib/fuel-fill"
import { decodeAmazonCsv, isAmazonTransactionCsv, parseAmazonTransactionCsv } from "@/lib/amazon-transaction-csv"
import { amazonSettlementRows, decodeSettlement, isAmazonSettlementReport, matchAmazonSettlementAuszug, parseAmazonSettlementReport, withAmazonSettlementAuszugLines } from "@/lib/amazon-settlement-report"
import { deleteReceipt, listReceipts, saveAmazonCsvReceipts, saveReceipt } from "@/lib/receipt-store"
import { saveAuszugReceiptLink } from "@/lib/auszug-receipt-link-store"
import { lineColumn } from "@/lib/finance-bank"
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
  amazonCsv?: boolean
  amazonSettlement?: boolean
  amazonColumn?: "lieferung" | "garten" | "printen" | null
  unclear?: boolean
  pending?: boolean
}

export type ReceiptReadState =
  | ({ ok: true } & ReceiptReadItem & { entries: ReceiptReadItem[]; zipUploadId?: string; skippedMatched?: number })
  | { ok: false; error: string }
  | null

export type ReceiptDuplicateRef = { id: string; seller: string; date: string; gross: number; category: string; invoiceNumber?: string }
export type ReceiptSaveState =
  | { ok: true; added: number; skipped: number; existing?: ReceiptDuplicateRef; auszugLineId?: string; auszugLineIds?: string[]; settlementMatches?: Array<{ label: string; gross: number; date: string; lineId: string; matched: boolean; note: string }> }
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

export async function beginFinanceZipUploadAction(size: number, name: string) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  return beginFinanceZipUpload(size, name)
}

export async function writeFinanceZipChunkAction(formData: FormData) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const id = String(formData.get("id") ?? "")
  const index = Number(formData.get("index"))
  const chunk = formData.get("chunk")
  if (!(chunk instanceof File) || chunk.size === 0) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
  return writeFinanceZipChunk(id, index, new Uint8Array(await chunk.arrayBuffer()))
}

export async function readFinanceReceipt(_previous: ReceiptReadState, formData: FormData): Promise<ReceiptReadState> {
  try {
    if (!(await financeOpen())) return { ok: false, error: "Нет доступа." }
    const uploaded = await receiptUploadBytes(formData)
    if (!uploaded.ok) return uploaded
    if (isFinanceZip(uploaded.bytes) || uploaded.name.toLowerCase().endsWith(".zip")) {
      const listed = listFinanceZip(uploaded.bytes, "receipt")
      if (!listed.ok) return listed
      let zipUploadId = uploaded.zipUploadId
      if (!zipUploadId) {
        const stored = await storeFinanceZipUpload(uploaded.name, uploaded.bytes)
        if (stored.ok) zipUploadId = stored.id
      }
      const pending = await pendingMatchedZipFiles(listed.files)
      const entries = pending.files.map((name) => pendingReceipt(name))
      const first = entries[0]
      if (!first) {
        return {
          ok: false,
          error: pending.skipped > 0 ? "Все чеки из этого ZIP уже загружены и совпали с проводкой." : "В ZIP нет читаемых чеков.",
        }
      }
      if (!zipUploadId) return { ok: false, error: "ZIP не собран. Выберите файл ещё раз." }
      const zipRead = { ok: true as const, ...first, entries, zipUploadId, skippedMatched: pending.skipped }
      await rememberUploadHold(formData, "zip", uploaded.name, zipUploadId, entries, pending.skipped)
      return zipRead
    }
    let storageId = uploaded.zipUploadId
    if (!storageId) {
      const stored = await storeFinanceHeldReceipt(uploaded.name, uploaded.bytes)
      if (!stored.ok) return stored
      storageId = stored.id
    }
    const uploads = receiptUploads(uploaded.name, uploaded.bytes, storageId)
    if (!uploads.ok) return uploads
    const firstFile = uploads.files[0]
    if (!firstFile) return { ok: false, error: "Выберите PDF, JPEG, PNG или ZIP." }
    const read = await readReceiptBytes(firstFile.name, firstFile.bytes)
    if (!read.ok) return read
    await rememberUploadHold(formData, "receipt", uploaded.name, storageId, [read.item], 0)
    return { ok: true, ...read.item, entries: [read.item], zipUploadId: storageId }
  } catch {
    return { ok: false, error: "Чек не прочитан. Выберите файл ещё раз и нажмите «Прочитать»." }
  }
}

export async function setFinanceUploadHoldIndex(column: string, index: number) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  if (!isFinanceColumn(column) || !Number.isInteger(index) || index < 0) return { ok: false as const, error: "Нет такой загрузки." }
  const book = await readFinanceUploadBook()
  const hold = book[column]
  if (!hold) return { ok: false as const, error: "Нет такой загрузки." }
  if (index >= hold.entries.length) {
    await writeFinanceUploadBook(dropFinanceUpload(book, column))
    revalidatePath("/finance")
    return { ok: true as const }
  }
  await writeFinanceUploadBook(rememberFinanceUpload(book, { ...hold, index, updatedAt: new Date().toISOString() }))
  return { ok: true as const }
}

export async function clearFinanceUploadHold(column: string) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  if (!isFinanceColumn(column)) return { ok: false as const, error: "Нет такой загрузки." }
  await writeFinanceUploadBook(dropFinanceUpload(await readFinanceUploadBook(), column))
  revalidatePath("/finance")
  return { ok: true as const }
}

async function rememberUploadHold(
  formData: FormData,
  kind: "zip" | "receipt",
  name: string,
  storageId: string,
  entries: ReceiptReadItem[],
  skippedMatched: number,
) {
  const column = String(formData.get("column") ?? "")
  if (!isFinanceColumn(column)) return
  const book = await readFinanceUploadBook()
  await writeFinanceUploadBook(
    rememberFinanceUpload(
      book,
      financeUploadHoldFromRead({ column, kind, name, storageId, entries, skippedMatched }),
    ),
  )
}

export async function readFinanceReceiptEntry(formData: FormData): Promise<ReceiptReadItem | { error: string }> {
  try {
    if (!(await financeOpen())) return { error: "Нет доступа." }
    const uploaded = await receiptUploadBytes(formData)
    if (!uploaded.ok) return { error: uploaded.error }
    const entry = String(formData.get("entry") ?? "")
    const chosen = receiptUploadFile(uploaded.name, uploaded.bytes, entry)
    if (!chosen) return { error: "Файл чека не приложен. Загрузите его ещё раз." }
    const read = await readReceiptBytes(chosen.name, chosen.bytes)
    if (!read.ok) return { error: read.error }
    return read.item
  } catch {
    return { error: "Чек не прочитан. Выберите файл ещё раз и нажмите «Прочитать»." }
  }
}

export async function saveFinanceReceipt(_previous: ReceiptSaveState, formData: FormData): Promise<ReceiptSaveState> {
  if (!(await financeOpen())) return { ok: false, error: "Нет доступа." }
  const packedUpload = await receiptUploadBytes(formData)
  if (!packedUpload.ok) return { ok: false, error: packedUpload.error === "Выберите PDF, JPEG, PNG, CSV или ZIP." ? "Файл чека не приложен. Загрузите его ещё раз." : packedUpload.error }
  const entry = String(formData.get("entry") ?? "")
  const chosen = receiptUploadFile(packedUpload.name, packedUpload.bytes, entry)
  if (!chosen) return { ok: false, error: "Файл чека не приложен. Загрузите его ещё раз." }
  const bytes = chosen.bytes
  if (isAmazonSettlementReport(bytes)) {
    const report = parseAmazonSettlementReport(decodeSettlement(bytes))
    if (!report) return { ok: false, error: "Отчёт Amazon о выплате не прочитан." }
    const chosenColumn = String(formData.get("amazonColumn") ?? "")
    const column = isFinanceColumn(chosenColumn) ? chosenColumn : report.column
    if (!column) return { ok: false, error: "Выберите колонку: Brötli, Gartenarbeit или Brötli Printen." }
    const rows = amazonSettlementRows(report)
    const saved = await saveAmazonCsvReceipts({
      fileName: chosen.name.slice(0, 120),
      bytes,
      column,
      rows,
    })
    if (!saved.ok) return saved
    revalidatePath("/finance")
    const settlementMatches = await linkAmazonSettlementAuszug(rows, column)
    const auszugLineIds = settlementMatches.filter((row) => row.matched && row.lineId).map((row) => row.lineId)
    return { ...saved, auszugLineId: auszugLineIds[0] ?? "", auszugLineIds, settlementMatches }
  }
  if (isAmazonTransactionCsv(bytes)) {
    const rows = parseAmazonTransactionCsv(decodeAmazonCsv(bytes))
    if (rows.length === 0) return { ok: false, error: "В CSV Amazon нет строк транзакций." }
    const saved = await saveAmazonCsvReceipts({
      fileName: chosen.name.slice(0, 120),
      bytes,
      rows: rows.map((row) => ({
        date: row.date,
        seller: row.seller,
        category: row.category,
        gross: row.amount,
        invoiceNumber: row.invoiceNumber,
      })),
    })
    if (!saved.ok) return saved
    revalidatePath("/finance")
    const expenses = rows.filter((row) => row.expense)
    const auszugLineId = saved.added > 0
      ? await auszugLineForReceipt(expenses.map((row) => ({ date: row.date, dateRecognized: true, gross: row.amount, seller: row.seller })))
      : ""
    return { ...saved, auszugLineId }
  }
  const category = String(formData.get("category") ?? "")
  if (!isReceiptCategory(category)) return { ok: false, error: "Выберите категорию." }
  const record = receiptRecordDate(formData.get("dateRecognized") === "1" ? String(formData.get("date") ?? "") : null, uploadDay())
  const amountText = String(formData.get("amount") ?? "").trim()
  const gross = Math.round(Number(amountText.replace(",", ".")) * 100) / 100
  if (!amountText || !Number.isFinite(gross) || Math.abs(gross) > 100000) return { ok: false, error: "Укажите сумму чека." }
  const seller = String(formData.get("seller") ?? "").trim().slice(0, 80)
  const statedNumber = String(formData.get("invoiceNumber") ?? "").trim() || receiptInvoiceNumber("", packedUpload.name)
  const kind = expenseUploadKind(bytes)
  if (!kind || kind === "heic") return { ok: false, error: "Нужен PDF, JPEG или PNG." }
  const chosenRate = Number(formData.get("vatRate"))
  const vat = receiptVat(gross, category, isReceiptVatRate(chosenRate) ? chosenRate : undefined)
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
    const savedIds: string[] = []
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
      if (saved.added > 0 && saved.id) savedIds.push(saved.id)
    }
    revalidatePath("/finance")
    const auszugLineId = added > 0 ? await auszugLineForSavedReceipts(savedIds) : ""
    return { ok: true, added, skipped, existing, auszugLineId }
  }
  const only = split?.[0]
  const savedCategory = only?.category ?? category
  const savedGross = only?.gross ?? gross
  const savedVat = receiptVat(savedGross, savedCategory, isReceiptVatRate(chosenRate) ? chosenRate : undefined)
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
  const auszugLineId = saved.added > 0 && saved.id ? await auszugLineForSavedReceipts([saved.id]) : ""
  return { ...saved, auszugLineId }
}

async function linkAmazonSettlementAuszug(
  rows: ReturnType<typeof amazonSettlementRows>,
  column: FinanceColumn,
) {
  const receiptsForLines = await listReceipts()
  const lines = withAmazonSettlementAuszugLines(await listAuszugLines(), receiptsForLines).map((line) => ({
    id: line.id,
    date: line.date,
    amount: line.amount,
    signed: line.signed,
    column: lineColumn(line),
  }))
  const matches = matchAmazonSettlementAuszug(rows, lines, column)
  const receipts = await listReceipts()
  for (const match of matches) {
    if (!match.matched || !match.lineId) continue
    const row = rows.find((item) => item.category === match.category && item.gross === match.gross)
    const receipt = receipts.find((item) => item.invoiceNumber === row?.invoiceNumber)
    if (!receipt) continue
    await saveAuszugReceiptLink(match.lineId, receipt.id)
  }
  return matches
}

async function auszugLineForReceipt(receipts: Array<{ date: string; dateRecognized: boolean; gross: number; seller: string }>) {
  const lines = await listAuszugLines()
  return matchedAuszugLineId(
    lines,
    receipts.map((receipt, index) => ({ id: `saved-${index + 1}`, ...receipt })),
  )
}

async function auszugLineForSavedReceipts(ids: readonly string[]) {
  const lines = await listAuszugLines()
  const receipts = await expandBakeryReceipts(await listReceipts())
  const book = receipts.map((row) => ({
    id: row.id,
    date: row.date,
    dateRecognized: row.dateRecognized,
    gross: row.gross,
    seller: row.seller,
    fileName: row.fileName,
    invoiceNumber: row.invoiceNumber,
    category: row.category,
  }))
  for (const id of ids) {
    const lineId = matchedAuszugLineIdForReceipt(lines, book, id)
    if (lineId) return lineId
    const part = book.find((row) => row.id.startsWith(`${id}:`))
    if (!part) continue
    const partLine = matchedAuszugLineIdForReceipt(lines, book, part.id)
    if (partLine) return partLine
  }
  return ""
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
  const uploadId = String(formData.get("zipUploadId") ?? "")
  const chosenColumn = String(formData.get("column") ?? "")
  const column = isFinanceColumn(chosenColumn) ? chosenColumn : null
  const files = formData.getAll("auszug").filter((file): file is File => file instanceof File && file.size > 0)
  if (files.length === 0 && !uploadId) return { ok: false as const, error: "Выберите CSV, текст, PDF или ZIP выписки." }
  const parsed = []
  if (uploadId) {
    const bytes = await readFinanceZipUpload(uploadId)
    if (!bytes) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
    const name = String(formData.get("receiptName") ?? formData.get("auszugName") ?? "archiv.zip")
    const packed = await readAuszugZip(name, bytes, column)
    if (!packed.ok) return packed
    parsed.push(...packed.files)
  }
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (isFinanceZip(bytes) || file.name.toLowerCase().endsWith(".zip")) {
      const packed = await readAuszugZip(file.name, bytes, column)
      if (!packed.ok) return packed
      parsed.push(...packed.files)
      continue
    }
    const one = await readAuszugFile(file)
    if (!one.ok) return one
    parsed.push(one)
  }
  if (parsed.length === 0) return { ok: false as const, error: "В ZIP не вижу проводок для этой колонки." }
  return { ok: true as const, files: parsed }
}

async function readAuszugZip(name: string, bytes: Uint8Array, column: FinanceColumn | null) {
  if (bytes.byteLength > FINANCE_ZIP_MAX_UPLOAD) return { ok: false as const, error: financeZipTooBigError() }
  const unpacked = unpackFinanceZip(bytes, "auszug")
  if (!unpacked.ok) return unpacked
  const hasTable = unpacked.files.some((file) => /\.(csv|txt)$/i.test(file.name))
  const files = []
  for (const inner of unpacked.files) {
    if (hasTable && inner.name.toLowerCase().endsWith(".pdf")) continue
    if (/\.(csv|txt)$/i.test(inner.name) && !isFinanceAuszugTable(decodeAuszugBytes(inner.bytes))) continue
    const one = await readAuszugBytes(inner.name, inner.bytes)
    if (!one.ok) continue
    const detected = detectFinanceBank(one.text, one.file.name)
    if (column && detected && columnForBank(detected) !== column) continue
    files.push(one)
  }
  if (files.length === 0) return { ok: false as const, error: "В ZIP не вижу проводок для этой колонки." }
  return { ok: true as const, files, name }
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
  return deleteReceipt(id)
}

export async function attachFinanceAuszugReceipt(lineId: string, formData: FormData) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  const line = (await listAuszugLines()).find((item) => item.id === lineId)
  if (!line) return { ok: false as const, error: "Проводка не найдена." }
  const uploaded = formData.get("receipt")
  if (!(uploaded instanceof File) || uploaded.size === 0) return { ok: false as const, error: "Выберите PDF, JPEG или PNG." }
  const bytes = new Uint8Array(await uploaded.arrayBuffer())
  const read = await readReceiptBytes(uploaded.name.slice(0, 120), bytes)
  if (!read.ok) return read
  if (read.item.amazonCsv) return { ok: false as const, error: "Для строки выписки нужен PDF, JPEG или PNG." }
  if (read.item.amazonSettlement) {
    const report = parseAmazonSettlementReport(decodeSettlement(bytes))
    if (!report) return { ok: false as const, error: "Отчёт Amazon о выплате не прочитан." }
    if (!auszugReceiptFitsLine(line, report.payoutAmount)) {
      return {
        ok: false as const,
        error: `Сумма выплаты ${report.payoutAmount.toFixed(2).replace(".", ",")} € не совпадает с проводкой ${line.amount.toFixed(2).replace(".", ",")} €.`,
      }
    }
    const column = lineColumn(line)
    const rows = amazonSettlementRows(report)
    const saved = await saveAmazonCsvReceipts({
      fileName: uploaded.name.slice(0, 120),
      bytes,
      column,
      rows,
    })
    if (!saved.ok) return saved
    const payout = (await listReceipts()).find((row) => row.invoiceNumber === rows[0]?.invoiceNumber)
    const receiptId = payout?.id ?? ""
    if (!receiptId) return { ok: false as const, error: "Чек не записан." }
    const linked = await saveAuszugReceiptLink(line.id, receiptId)
    if (!linked.ok) return linked
    revalidatePath("/finance")
    revalidatePath("/ledger")
    return { ok: true as const, matched: true as const }
  }
  if (read.item.amount == null) return { ok: false as const, error: "Сумма в документе не прочитана." }
  if (!auszugReceiptFitsLine(line, read.item.amount)) {
    return {
      ok: false as const,
      error: `Сумма документа ${read.item.amount.toFixed(2).replace(".", ",")} € не совпадает с проводкой ${line.amount.toFixed(2).replace(".", ",")} €.`,
    }
  }
  const category = paperclipCategory(read.item.category, lineColumn(line))
  const record = receiptRecordDate(read.item.date, uploadDay())
  const vat = receiptVat(read.item.amount, category)
  const saved = await saveReceipt({
    receiptDate: record.recognized ? record.date : null,
    uploadedOn: record.date,
    seller: read.item.seller || line.counterparty,
    category,
    gross: read.item.amount,
    net: vat.net,
    vat: vat.vat,
    rate: vat.rate,
    counted: vat.counted,
    fileName: uploaded.name.slice(0, 120),
    invoiceNumber: read.item.invoiceNumber,
    bytes,
  })
  if (!saved.ok) return saved
  const receiptId = saved.added > 0 && saved.id ? saved.id : saved.existing?.id ?? ""
  if (!receiptId) return { ok: false as const, error: "Чек не записан." }
  if (saved.existing && !auszugReceiptFitsLine(line, saved.existing.gross)) {
    return { ok: false as const, error: "Такой чек уже есть, но его сумма не совпадает с этой проводкой." }
  }
  const linked = await saveAuszugReceiptLink(line.id, receiptId)
  if (!linked.ok) return linked
  revalidatePath("/finance")
  revalidatePath("/ledger")
  return { ok: true as const, matched: true as const }
}

function paperclipCategory(guessed: ReceiptCategory | null, column: FinanceColumn): ReceiptCategory {
  if (guessed && isReceiptCategory(guessed)) return guessed
  if (column === "garten") return "garten"
  if (column === "printen") return "printen"
  return "other"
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

export async function setFinanceAuszugCategory(id: string, category: string) {
  if (!(await financeOpen())) return { ok: false as const, error: "Нет доступа." }
  if (!isAuszugCategory(category)) return { ok: false as const, error: "Нет такой категории." }
  const saved = await setAuszugCategory(id, category)
  if (saved.ok) {
    revalidatePath("/finance")
    revalidatePath("/ledger")
  }
  return saved
}

async function receiptUploadBytes(formData: FormData) {
  const uploadId = String(formData.get("zipUploadId") ?? "")
  if (uploadId) {
    const bytes = await readFinanceZipUpload(uploadId)
    if (!bytes) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
    const name = String(formData.get("receiptName") ?? "") || "archiv.zip"
    return { ok: true as const, name, bytes, zipUploadId: uploadId }
  }
  const file = formData.get("receipt")
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: "Выберите PDF, JPEG, PNG, CSV или ZIP." }
  return { ok: true as const, name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), zipUploadId: "" }
}

async function pendingMatchedZipFiles(files: readonly string[]) {
  const stored = await listReceipts()
  const receipts = await expandBakeryReceipts(stored)
  const book = receipts.map((row) => ({
    id: row.id,
    date: row.date,
    dateRecognized: row.dateRecognized,
    gross: row.gross,
    seller: row.seller,
    fileName: row.fileName,
    invoiceNumber: row.invoiceNumber,
    category: row.category,
  }))
  const matched = applyManualAuszugLinks(matchAuszug(await listAuszugLines(), book), await listAuszugReceiptLinks(), book)
  return receiptZipPendingFiles(files, stored, matchedReceiptFileIds(matched.receipts))
}

function pendingReceipt(name: string): ReceiptReadItem {
  return {
    entry: name,
    fileName: name.slice(0, 120),
    category: null,
    sure: false,
    seller: "",
    amount: null,
    date: null,
    invoiceNumber: "",
    broetliAmount: null,
    printenAmount: null,
    note: "",
    pending: true,
  }
}

const receiptUnpackCache = new Map<string, ReturnType<typeof unpackFinanceZip>>()

function receiptUploadFile(name: string, bytes: Uint8Array, entry: string) {
  if (isFinanceZip(bytes) || name.toLowerCase().endsWith(".zip")) {
    if (!entry) return null
    return readFinanceZipFile(bytes, entry)
  }
  if (entry && entry !== name) return null
  return { name, bytes }
}

function receiptUploads(name: string, bytes: Uint8Array, zipUploadId = "") {
  if (zipUploadId) {
    const cached = receiptUnpackCache.get(zipUploadId)
    if (cached) return cached
  }
  let unpacked: ReturnType<typeof unpackFinanceZip> | { ok: true; files: Array<{ name: string; bytes: Uint8Array }> }
  if (isFinanceZip(bytes) || name.toLowerCase().endsWith(".zip")) {
    if (bytes.byteLength > FINANCE_ZIP_MAX_UPLOAD) unpacked = { ok: false as const, error: financeZipTooBigError() }
    else unpacked = unpackFinanceZip(bytes, "receipt")
  } else if (bytes.byteLength > FINANCE_FILE_MAX) unpacked = { ok: false as const, error: "Файл больше 8 МБ." }
  else unpacked = { ok: true as const, files: [{ name, bytes }] }
  if (zipUploadId && unpacked.ok) receiptUnpackCache.set(zipUploadId, unpacked)
  return unpacked
}

async function readReceiptBytes(name: string, bytes: Uint8Array): Promise<{ ok: true; item: ReceiptReadItem; parts?: unknown } | { ok: false; error: string }> {
  if (isAmazonSettlementReport(bytes)) {
    const report = parseAmazonSettlementReport(decodeSettlement(bytes))
    if (!report) return { ok: false as const, error: "Отчёт Amazon о выплате не прочитан." }
    return {
      ok: true as const,
      item: {
        entry: name,
        fileName: name.slice(0, 120),
        category: "payout",
        sure: true,
        seller: "Amazon Payments",
        amount: report.payoutAmount,
        date: report.payoutDate,
        invoiceNumber: report.settlementId,
        broetliAmount: null,
        printenAmount: null,
        amazonSettlement: true,
        amazonColumn: report.column,
        note: `Amazon выплата: период ${report.periodFrom} — ${report.periodTo}, дата ${report.payoutDate}, сумма ${report.payoutAmount.toFixed(2).replace(".", ",")} €, комиссия ${report.commission.toFixed(2).replace(".", ",")} €.`,
      },
    }
  }
  if (isAmazonTransactionCsv(bytes)) {
    const rows = parseAmazonTransactionCsv(decodeAmazonCsv(bytes))
    if (rows.length === 0) return { ok: false as const, error: "В CSV Amazon нет строк транзакций." }
    const expenses = rows.filter((row) => row.expense)
    const first = expenses[0] ?? rows[0]!
    return {
      ok: true as const,
      item: {
        entry: name,
        fileName: name.slice(0, 120),
        category: first.category,
        sure: true,
        seller: "Amazon",
        amount: null,
        date: first.date,
        invoiceNumber: first.invoiceNumber,
        broetliAmount: null,
        printenAmount: null,
        amazonCsv: true,
        note: `Amazon CSV: ${rows.length} строк. Каждая транзакция будет записана отдельно. Расходы: ${expenses.length}. Выплаты и продажи заказа не идут в расход.`,
      },
    }
  }
  const kind = expenseUploadKind(bytes)
  if (kind === "heic") return { ok: false as const, error: "Фото iPhone в HEIC. Сохраните его как JPEG." }
  if (!kind) return { ok: false as const, error: "Нужен PDF, JPEG, PNG или CSV Amazon." }
  let rows: string[] = []
  let confidence: number | null = null
  try {
    if (kind === "pdf") {
      rows = await invoiceRowsFromPdf(bytes)
    } else {
      const image = await invoiceReadFromImage(bytes)
      rows = image.rows
      confidence = image.confidence
    }
  } catch {
    rows = []
  }
  const unclear = await receiptPhotoUnclear(bytes, confidence)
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
        unclear,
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
      unclear,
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

export async function fillFinanceReceiptParses() {
  if (!(await financeOpen())) return 0
  const { fillMissingReceiptParses } = await import("@/lib/receipt-parse-fill")
  return fillMissingReceiptParses()
}

export async function refreshFinanceAmazonOrders(year: number, quarter: 0 | 1 | 2 | 3 | 4 = 0) {
  if (!(await financeOpen())) return null
  const selected = Number.isInteger(year) ? year : 0
  const selectedQuarter = quarter === 1 || quarter === 2 || quarter === 3 || quarter === 4 ? quarter : 0
  const [amazon, lines] = await Promise.all([getOrders(), listAuszugLines()])
  return {
    result: financeAmazonResult({
      year: selected,
      quarter: selectedQuarter,
      orders: amazon.ok ? amazon.orders : [],
      lines,
    }),
    error: amazon.ok ? "" : amazon.error,
    cacheNote: amazon.ok && amazon.fromCache ? AMAZON_ORDERS_CACHE_NOTE : "",
  }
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
    software: "софт",
    printen: "Printen",
    lizenz: "лицензия",
    versand: "доставка",
    verpackung: "упаковка",
    gebuehr: "комиссия Amazon",
    werbung: "реклама Amazon",
    fba: "FBA",
    payout: "выплата Amazon",
    amazon_sale: "продажа Amazon",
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
