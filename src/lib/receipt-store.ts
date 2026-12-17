import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { documentFile } from "@/lib/printen-expense-file"
import { receiptRecordDate, uploadDay, type ReceiptCategory } from "@/lib/receipt-sort"
import { readDataText, writeDataText, writeStoredBytes } from "@/lib/stored-json"

const NAME = "receipt-book.json"
const FILE = path.join(process.cwd(), "data", NAME)
const DIR = path.join(process.cwd(), "data", "receipt-book")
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
  rate: 0 | 19
  counted: boolean
  fileName: string
}

export async function listReceipts(): Promise<StoredReceipt[]> {
  const body = await readBook()
  if (!body) return []
  try {
    const parsed: unknown = JSON.parse(body)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isStoredReceipt).map((row) => ({ ...row, dateRecognized: row.dateRecognized !== false }))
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
  rate: 0 | 19
  counted: boolean
  fileName: string
  bytes: Uint8Array
}) {
  const file = documentFile(input.bytes)
  if (!file || input.bytes.byteLength < 5 || input.bytes.byteLength > MAX_BYTES) return { ok: false as const, error: "Нужен PDF, JPEG или PNG не больше 8 МБ." }
  const current = await listReceipts()
  const seller = input.seller.trim().slice(0, 80) || "Без названия"
  const record = receiptRecordDate(input.receiptDate, input.uploadedOn && /^\d{4}-\d{2}-\d{2}$/.test(input.uploadedOn) ? input.uploadedOn : uploadDay())
  const same = current.find(
    (row) => row.date === record.date && row.category === input.category && row.gross === input.gross && row.seller === seller,
  )
  if (same) return { ok: true as const, added: 0, skipped: 1 }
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
  }
  const written = await writeBook(JSON.stringify([...current, next], null, 2))
  if (!written) return { ok: false as const, error: "Не удалось записать книгу чеков." }
  return { ok: true as const, added: 1, skipped: 0 }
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
    (row.category === "fuel" || row.category === "ads" || row.category === "printen" || row.category === "other") &&
    typeof row.gross === "number" &&
    typeof row.vat === "number" &&
    typeof row.counted === "boolean"
  )
}
