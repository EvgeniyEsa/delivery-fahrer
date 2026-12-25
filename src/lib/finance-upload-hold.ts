import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { isFinanceColumn, type FinanceColumnId } from "./finance-expand.ts"
import { localDataPath } from "./local-data-dir.ts"
import { isReceiptCategory, type ReceiptCategory } from "./receipt-sort.ts"
import { readStoredText, writeDataText } from "./stored-json.ts"

const NAME = "finance-upload-hold.json"

export type FinanceUploadEntry = {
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

export type FinanceUploadHold = {
  column: FinanceColumnId
  kind: "zip" | "receipt"
  name: string
  storageId: string
  entries: FinanceUploadEntry[]
  index: number
  skippedMatched: number
  updatedAt: string
}

export type FinanceUploadBook = Partial<Record<FinanceColumnId, FinanceUploadHold>>

export function rememberFinanceUpload(book: FinanceUploadBook, hold: FinanceUploadHold): FinanceUploadBook {
  return { ...book, [hold.column]: clampHold(hold) }
}

export function restoreFinanceUpload(book: FinanceUploadBook, column: FinanceColumnId): FinanceUploadHold | null {
  const hold = book[column]
  if (!hold || hold.entries.length === 0 || hold.index >= hold.entries.length) return null
  return clampHold(hold)
}

export function advanceFinanceUpload(hold: FinanceUploadHold, index: number): FinanceUploadHold {
  return clampHold({ ...hold, index, updatedAt: new Date().toISOString() })
}

export function dropFinanceUpload(book: FinanceUploadBook, column: FinanceColumnId): FinanceUploadBook {
  const next = { ...book }
  delete next[column]
  return next
}

export function financeUploadHoldFromRead(input: {
  column: FinanceColumnId
  kind: "zip" | "receipt"
  name: string
  storageId: string
  entries: FinanceUploadEntry[]
  skippedMatched?: number
}): FinanceUploadHold {
  return clampHold({
    column: input.column,
    kind: input.kind,
    name: input.name.slice(0, 180),
    storageId: input.storageId,
    entries: input.entries,
    index: 0,
    skippedMatched: input.skippedMatched ?? 0,
    updatedAt: new Date().toISOString(),
  })
}

export function parseFinanceUploadBook(raw: string): FinanceUploadBook {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return {}
    const book: FinanceUploadBook = {}
    for (const column of ["lieferung", "garten", "printen"] as const) {
      const hold = (parsed as Record<string, unknown>)[column]
      const restored = readHold(hold, column)
      if (restored) book[column] = restored
    }
    return book
  } catch {
    return {}
  }
}

export async function readFinanceUploadBook(dir = path.dirname(localDataPath(NAME))) {
  const remote = await readStoredText(NAME)
  if (remote) return parseFinanceUploadBook(remote)
  try {
    return parseFinanceUploadBook(await readFile(path.join(dir, NAME), "utf8"))
  } catch {
    return {}
  }
}

export async function writeFinanceUploadBook(book: FinanceUploadBook, dir = path.dirname(localDataPath(NAME))) {
  const body = JSON.stringify(book)
  const remote = await writeDataText(NAME, body)
  let local = false
  try {
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, NAME), body)
    local = true
  } catch {
    local = false
  }
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return remote || local
}

function clampHold(hold: FinanceUploadHold): FinanceUploadHold {
  const index = Math.max(0, Math.min(hold.index, hold.entries.length))
  return { ...hold, index, skippedMatched: Math.max(0, hold.skippedMatched) }
}

function readHold(value: unknown, column: FinanceColumnId): FinanceUploadHold | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<FinanceUploadHold>
  if (!isFinanceColumn(row.column) || row.column !== column) return null
  if (row.kind !== "zip" && row.kind !== "receipt") return null
  if (typeof row.name !== "string" || typeof row.storageId !== "string" || !row.storageId) return null
  if (!Array.isArray(row.entries) || row.entries.length === 0) return null
  const entries = row.entries.filter(isEntry)
  if (entries.length === 0) return null
  return clampHold({
    column,
    kind: row.kind,
    name: row.name.slice(0, 180),
    storageId: row.storageId,
    entries,
    index: Number(row.index) || 0,
    skippedMatched: Number(row.skippedMatched) || 0,
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : "",
  })
}

function isEntry(value: unknown): value is FinanceUploadEntry {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<FinanceUploadEntry>
  if (typeof row.entry !== "string" || typeof row.fileName !== "string") return false
  if (row.category != null && !isReceiptCategory(row.category)) return false
  return true
}
