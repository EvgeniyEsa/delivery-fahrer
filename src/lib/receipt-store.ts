import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { documentFile } from "@/lib/printen-expense-file"
import { dropReceipt } from "@/lib/finance-documents"
import { fillFromText } from "@/lib/fuel-fill"
import { findDuplicateReceipt } from "@/lib/receipt-duplicate"
import { isReceiptCategory, receiptRecordDate, receiptVat, uploadDay, type ReceiptCategory } from "@/lib/receipt-sort"
import { readDataText, readStoredBytes, writeDataText, writeStoredBytes } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const NAME = "receipt-book.json"
const FILE = localDataPath(NAME)
const DIR = localDataPath("receipt-book")
const MAX_BYTES = 8 * 1024 * 1024

export type StoredReceipt = {
  id: string
  savedAt: string
  date: string
  dateRecognized: boolean
  seller: string
  category: ReceiptCategory
  gross: number
  net: number
  vat: number
  rate: 0 | 7 | 19
  counted: boolean
  fileName: string
  invoiceNumber?: string
  liters?: number | null
  price?: number | null
}

export async function listReceipts(): Promise<StoredReceipt[]> {
  const body = await readBook()
  if (!body) return []
  try {
    const parsed: unknown = JSON.parse(body)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isStoredReceipt).map((row) => {
      const vat = receiptVat(row.gross, row.category)
      return { ...row, dateRecognized: row.dateRecognized !== false, net: vat.net, vat: vat.vat, rate: vat.rate, counted: vat.counted }
    })
  } catch {
    return []
  }
}

export async function saveReceipt(input: {
  receiptDate: string | null
  uploadedOn?: string
  seller: string
  category: ReceiptCategory
  gross: number
  net: number
  vat: number
  rate: 0 | 7 | 19
  counted: boolean
  fileName: string
  invoiceNumber?: string
  bytes: Uint8Array
  liters?: number | null
  price?: number | null
}) {
  const file = documentFile(input.bytes)
  if (!file || input.bytes.byteLength < 5 || input.bytes.byteLength > MAX_BYTES) return { ok: false as const, error: "Нужен PDF, JPEG или PNG не больше 8 МБ." }
  const current = await listReceipts()
  const seller = input.seller.trim().slice(0, 80) || "Без названия"
  const record = receiptRecordDate(input.receiptDate, input.uploadedOn && /^\d{4}-\d{2}-\d{2}$/.test(input.uploadedOn) ? input.uploadedOn : uploadDay())
  const invoiceNumber = (input.invoiceNumber ?? "").trim().slice(0, 40)
  const same = findDuplicateReceipt(current, { date: record.date, category: input.category, gross: input.gross, seller, invoiceNumber })
  if (same) {
    return {
      ok: true as const,
      added: 0,
      skipped: 1,
      existing: { id: same.id, seller: same.seller, date: same.date, gross: same.gross, category: same.category, invoiceNumber: same.invoiceNumber ?? invoiceNumber },
    }
  }
  const id = crypto.randomUUID()
  const stored = await writeReceiptFile(id, file.ext, input.bytes, file.type)
  if (!stored) return { ok: false as const, error: "Не удалось сохранить файл чека." }
  const next: StoredReceipt = {
    id,
    savedAt: new Date().toISOString(),
    date: record.date,
    dateRecognized: record.recognized,
    seller,
    category: input.category,
    gross: input.gross,
    net: input.net,
    vat: input.vat,
    rate: input.rate,
    counted: input.counted,
    fileName: input.fileName.slice(0, 120),
    invoiceNumber,
    liters: input.category === "fuel" ? input.liters ?? null : null,
    price: input.category === "fuel" ? input.price ?? null : null,
  }
  const written = await writeBook(JSON.stringify([...current, next], null, 2))
  if (!written) return { ok: false as const, error: "Не удалось записать книгу чеков." }
  return { ok: true as const, added: 1, skipped: 0 }
}

export async function readReceiptFile(id: string) {
  const fileId = id.split(":")[0] ?? id
  if (!/^[0-9a-f-]{8}-[0-9a-f-]{4}-[0-9a-f-]{4}-[0-9a-f-]{4}-[0-9a-f-]{12}$/i.test(fileId)) return null
  id = fileId
  for (const ext of ["jpg", "png", "pdf"] as const) {
    const local = await readLocalReceipt(id, ext)
    if (local) return local
    const remote = await readStoredBytes(`receipt-book/${id}.${ext}`)
    const file = remote ? documentFile(remote) : null
    if (remote && file) return { bytes: remote, type: file.type, name: `${id}.${file.ext}` }
  }
  return null
}

async function readLocalReceipt(id: string, ext: string) {
  try {
    const bytes = new Uint8Array(await readFile(path.join(DIR, `${id}.${ext}`)))
    const file = documentFile(bytes)
    if (!file) return null
    return { bytes, type: file.type, name: `${id}.${file.ext}` }
  } catch {
    return null
  }
}

export async function deleteReceipt(id: string) {
  const receiptId = id.split(":")[0] ?? id
  if (!receiptId) return { ok: false as const, error: "Чек не указан." }
  const current = await listReceipts()
  if (!current.some((row) => row.id === receiptId)) return { ok: false as const, error: "Чек не найден." }
  id = receiptId
  const written = await writeBook(JSON.stringify(dropReceipt(current, id), null, 2))
  if (!written) return { ok: false as const, error: "Не удалось удалить чек." }
  return { ok: true as const }
}

async function readBook() {
  try {
    return await readDataText(NAME)
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : ""
    if (code === "ENOENT") return null
    throw error
  }
}

async function writeBook(body: string) {
  const remote = await writeDataText(NAME, body)
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return remote || local
}

async function writeReceiptFile(id: string, ext: string, bytes: Uint8Array, contentType: string) {
  let local = false
  try {
    await mkdir(DIR, { recursive: true })
    await writeFile(path.join(DIR, `${id}.${ext}`), bytes)
    local = true
  } catch {
    local = false
  }
  const remote = await writeStoredBytes(`receipt-book/${id}.${ext}`, bytes, contentType)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return remote || local
}

function isStoredReceipt(value: unknown): value is StoredReceipt {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<StoredReceipt>
  return (
    typeof row.id === "string" &&
    typeof row.date === "string" &&
    (typeof row.dateRecognized === "boolean" || row.dateRecognized == null) &&
    typeof row.seller === "string" &&
    isReceiptCategory(row.category) &&
    typeof row.gross === "number" &&
    typeof row.vat === "number" &&
    typeof row.counted === "boolean"
  )
}
