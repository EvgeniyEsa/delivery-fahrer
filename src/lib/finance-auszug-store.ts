import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { auszugReplacementsForUpload, type AuszugReplacement } from "@/lib/auszug-replace"
import { applyAuszugCategory, applyAuszugInvestment, applyAuszugPrivate, auszugBookingKey, collapseAuszugPaymentDupes, decodeAuszugBytes, isAuszugCategory, missingAuszugLines, parseAuszug, projectAuszugLines, preserveAuszugCategory, preserveAuszugPrivate, type AuszugCategory, type AuszugLine } from "@/lib/finance-auszug"
import { expenseUploadKind } from "@/lib/printen-expense-file"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import {
  auszugMonth,
  auszugMonthsToReplace,
  defaultAuszugBank,
  dropAuszugFile,
  dropAuszugFilesForYear,
  dropAuszugYear,
  keepAuszugFilesOutsideUpload,
  keepAuszugOutsideUpload,
} from "@/lib/finance-documents"
import { listStoredNames, readDataText, readStoredBytes, writeDataText, writeStoredBytes } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export type AuszugStoredFile = {
  id: string
  fileName: string
  fileKey: string
  uploadedAt: string
  column: NonNullable<AuszugLine["column"]>
  bank: NonNullable<AuszugLine["bank"]>
  months: string[]
}

const NAME = "finance-auszug.json"
const FILE = localDataPath(NAME)

export async function listAuszugLines(): Promise<AuszugLine[]> {
  const body = await readBook()
  if (!body) return []
  try {
    const parsed: unknown = JSON.parse(body)
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { lines?: unknown }).lines)) return []
    return (parsed as { lines: unknown[] }).lines.flatMap((row) =>
      isLine(row)
        ? [{ ...row, private: row.private === true, investment: row.investment === true, printenExpense: row.printenExpense === true, broetliExpense: row.broetliExpense === true, softwareExpense: row.softwareExpense === true, betriebsausgabeExpense: row.betriebsausgabeExpense === true, storno: row.storno === true, bank: row.bank, column: row.column ?? (row.bank ? undefined : "lieferung") }]
        : [],
    )
  } catch {
    return []
  }
}

export async function saveAuszug(input: {
  fileName: string
  lines: AuszugLine[]
  bytes: Uint8Array
  bank?: AuszugLine["bank"]
  column?: AuszugLine["column"]
}) {
  if (input.lines.length === 0) return { ok: false as const, error: "В выписке нет проводок." }
  const current = await listAuszugLines()
  const column = input.column ?? "lieferung"
  const incomingBank = input.bank ?? defaultAuszugBank(column)
  const kept = keepAuszugOutsideUpload(current, input.lines, column, incomingBank)
  const keptKeys = new Set(kept.map((line) => auszugBookingKey(line)))
  const incoming = input.lines
    .filter((line) => !keptKeys.has(auszugBookingKey(line)))
    .map((line, index) => ({
      ...line,
      id: `${column}-${line.date}-${index + 1}`,
      bank: input.bank,
      column,
    }))
  const lines = collapseAuszugPaymentDupes([...kept, ...preserveAuszugCategory(current, preserveAuszugPrivate(current, incoming))]).sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id))
  const fileKey = `finance-auszug/${Date.now()}-${safeName(input.fileName)}`
  const uploadedAt = new Date().toISOString()
  const book = await readBookObject()
  const replaced = auszugMonthsToReplace(
    input.lines,
    current.filter((line) => (line.column ?? "lieferung") === column && (line.bank ?? defaultAuszugBank(column)) === incomingBank),
  )
  const previousFiles = readAuszugFiles(book, current)
  const keptFiles = keepAuszugFilesOutsideUpload(previousFiles, column, incomingBank, replaced)
  const fresh = auszugReplacementsForUpload({
    files: previousFiles,
    kept: keptFiles,
    replaced,
    column,
    bank: incomingBank,
    replacedAt: uploadedAt,
    replacedBy: input.fileName.slice(0, 120),
  })
  const files = [
    ...keptFiles,
    {
      id: fileKey,
      fileName: input.fileName.slice(0, 120),
      fileKey,
      uploadedAt,
      column,
      bank: incomingBank,
      months: [...new Set(input.lines.map((line) => auszugMonth(line.date)).filter(Boolean))].sort(),
    },
  ]
  const history = [...readAuszugReplacements(book), ...fresh].slice(-40)
  const body = JSON.stringify(
    { fileName: input.fileName.slice(0, 120), fileKey, uploadedAt, files, lines, replaced: history },
    null,
    2,
  )
  const written = await writeBook(body)
  if (!written) return { ok: false as const, error: "Не удалось сохранить выписку." }
  await writeStoredBytes(fileKey, input.bytes, "application/octet-stream")
  return { ok: true as const, added: input.lines.length, kept: kept.length, replaced: fresh }
}

export async function restoreMissingAuszugLines() {
  const current = await listAuszugLines()
  const files = await listAuszugFiles()
  const sources: { column: NonNullable<AuszugLine["column"]>; bank: NonNullable<AuszugLine["bank"]>; lines: AuszugLine[] }[] = []
  for (const file of files) {
    const bytes = await readStoredBytes(file.fileKey)
    if (!bytes) continue
    const text = await storedAuszugText(bytes)
    if (!text) continue
    sources.push({ column: file.column, bank: file.bank, lines: parseAuszug(text) })
  }
  if (sources.length === 0) return { added: 0 }
  const covered = new Set(sources.map((source) => `${source.column}|${source.bank}`))
  const lineBank = (line: AuszugLine) => {
    const column = line.column ?? "lieferung"
    return `${column}|${line.bank ?? (column === "garten" ? "first" : column === "printen" ? "revolut" : "commerzbank")}`
  }
  const untouched = current.filter((line) => !covered.has(lineBank(line)))
  const projected = [...untouched, ...projectAuszugLines(current.filter((line) => covered.has(lineBank(line))), sources)]
  const added = Math.max(0, projected.length - current.length)
  if (projected.length === current.length && projected.every((line) => current.some((item) => item.id === line.id))) return { added: 0 }
  const lines = projected.sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id))
  const written = await writeLines(lines)
  if (!written) return { added: 0 }
  return { added }
}

async function storedAuszugText(bytes: Uint8Array) {
  const kind = expenseUploadKind(bytes)
  if (kind === "jpeg" || kind === "png" || kind === "heic") return ""
  try {
    return kind === "pdf" ? (await invoiceRowsFromPdf(bytes)).join("\n") : decodeAuszugBytes(bytes)
  } catch {
    return ""
  }
}

export async function listAuszugFiles() {
  const book = await readBookObject()
  return readAuszugFiles(book, await listAuszugLines())
}

export async function listAuszugReplacements(): Promise<AuszugReplacement[]> {
  return readAuszugReplacements(await readBookObject())
}

export async function readAuszugMeta() {
  const book = await readBookObject()
  const named = typeof book?.fileName === "string" ? book.fileName : ""
  const key = await auszugKey(book)
  const storedName = key.split("/").at(-1) || ""
  return { fileName: named || storedName, fileKey: key }
}

export async function readAuszugFile(id = "") {
  const files = await listAuszugFiles()
  const chosen = id ? files.find((file) => file.id === id || file.fileKey === id) : files.at(-1)
  const fileKey = chosen?.fileKey || (id ? "" : (await readAuszugMeta()).fileKey)
  if (!fileKey) return null
  const bytes = await readStoredBytes(fileKey)
  if (!bytes) return null
  return { bytes, name: chosen?.fileName || "auszug" }
}

function readAuszugFiles(book: Record<string, unknown> | null, lines: AuszugLine[]): AuszugStoredFile[] {
  const stored = Array.isArray(book?.files) ? book.files.flatMap((row) => (isFile(row) ? [row] : [])) : []
  if (stored.length > 0) return stored
  const fileName = typeof book?.fileName === "string" ? book.fileName : ""
  const fileKey = typeof book?.fileKey === "string" ? book.fileKey : ""
  if (!fileName || !fileKey.startsWith("finance-auszug/") || fileKey.includes("..")) return []
  const column = legacyColumn(fileName, lines)
  return [
    {
      id: fileKey,
      fileName,
      fileKey,
      uploadedAt: typeof book?.uploadedAt === "string" ? book.uploadedAt : "",
      column,
      bank: defaultAuszugBank(column),
      months: [...new Set(lines.filter((line) => (line.column ?? "lieferung") === column).map((line) => auszugMonth(line.date)).filter(Boolean))].sort(),
    },
  ]
}

function legacyColumn(fileName: string, lines: AuszugLine[]): NonNullable<AuszugLine["column"]> {
  if (/kontoumsaetze|fyrst|first[\s-]*bank/i.test(fileName)) return "garten"
  if (/revolut/i.test(fileName)) return "printen"
  const columns = [...new Set(lines.map((line) => line.column ?? "lieferung"))]
  return columns.length === 1 ? columns[0] ?? "lieferung" : "lieferung"
}

function readAuszugReplacements(book: Record<string, unknown> | null): AuszugReplacement[] {
  if (!book || !Array.isArray(book.replaced)) return []
  return book.replaced.flatMap((row) => (isReplacement(row) ? [row] : []))
}

function isReplacement(value: unknown): value is AuszugReplacement {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<AuszugReplacement>
  return (
    typeof row.column === "string" &&
    typeof row.bank === "string" &&
    Array.isArray(row.months) &&
    row.months.every((month) => typeof month === "string") &&
    typeof row.previousName === "string" &&
    typeof row.previousId === "string" &&
    typeof row.replacedAt === "string" &&
    typeof row.replacedBy === "string"
  )
}

function isFile(value: unknown): value is AuszugStoredFile {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<AuszugStoredFile>
  return (
    typeof row.id === "string" &&
    typeof row.fileName === "string" &&
    typeof row.fileKey === "string" &&
    row.fileKey.startsWith("finance-auszug/") &&
    !row.fileKey.includes("..") &&
    typeof row.uploadedAt === "string" &&
    (row.column === "lieferung" || row.column === "garten" || row.column === "printen") &&
    (row.bank === "commerzbank" || row.bank === "paypal" || row.bank === "first" || row.bank === "revolut") &&
    Array.isArray(row.months) &&
    row.months.every((month) => typeof month === "string")
  )
}

async function auszugKey(book: Record<string, unknown> | null) {
  const key = book && typeof book.fileKey === "string" ? book.fileKey : ""
  if (key.startsWith("finance-auszug/") && !key.includes("..")) return key
  const names = await listStoredNames("finance-auszug")
  const latest = names.find((name) => name && !name.endsWith("/"))
  return latest ? `finance-auszug/${latest}` : ""
}

export async function deleteAuszugFile(id: string) {
  if (!id) return { ok: false as const, error: "Выписка не указана." }
  const current = await listAuszugLines()
  const book = (await readBookObject()) ?? {}
  const files = readAuszugFiles(book, current)
  const dropped = dropAuszugFile(current, files, id)
  if (dropped.files.length === files.length) return { ok: false as const, error: "Выписка не найдена." }
  const written = await writeBook(JSON.stringify({ ...book, uploadedAt: new Date().toISOString(), files: dropped.files, lines: dropped.lines }, null, 2))
  if (!written) return { ok: false as const, error: "Не удалось удалить выписку." }
  return { ok: true as const, removed: dropped.removed }
}

export async function deleteAuszugYear(year: number, column?: AuszugLine["column"]) {
  if (!Number.isInteger(year)) return { ok: false as const, error: "Год не указан." }
  const current = await listAuszugLines()
  const scoped = column ? current.filter((line) => (line.column ?? "lieferung") === column) : current
  const keptOther = column ? current.filter((line) => (line.column ?? "lieferung") !== column) : []
  const lines = [...keptOther, ...dropAuszugYear(scoped, year)]
  if (lines.length === current.length) return { ok: false as const, error: "За этот год выписки нет." }
  const book = (await readBookObject()) ?? {}
  const files = dropAuszugFilesForYear(readAuszugFiles(book, current), year, column)
  const prefix = `${year}-`
  const replaced = readAuszugReplacements(book).filter((row) => {
    if (column && row.column !== column) return true
    return !row.months.every((month) => month.startsWith(prefix))
  })
  const written = await writeBook(JSON.stringify({ ...book, uploadedAt: new Date().toISOString(), files, lines, replaced }, null, 2))
  if (!written) return { ok: false as const, error: "Не удалось удалить выписку." }
  return { ok: true as const, removed: current.length - lines.length }
}

export async function setAuszugPrivate(id: string, value: boolean) {
  const current = await listAuszugLines()
  if (!current.some((line) => line.id === id)) return { ok: false as const, error: "Проводка не найдена." }
  const lines = applyAuszugPrivate(current, id, value)
  const written = await writeLines(lines)
  if (!written) return { ok: false as const, error: "Не удалось сохранить отметку." }
  return { ok: true as const }
}

export async function setAuszugInvestment(id: string, value: boolean) {
  const current = await listAuszugLines()
  if (!current.some((line) => line.id === id)) return { ok: false as const, error: "Проводка не найдена." }
  const lines = applyAuszugInvestment(current, id, value)
  const written = await writeLines(lines)
  if (!written) return { ok: false as const, error: "Не удалось сохранить отметку." }
  return { ok: true as const }
}

export async function setAuszugCategory(id: string, category: AuszugCategory) {
  if (!isAuszugCategory(category)) return { ok: false as const, error: "Нет такой категории." }
  const current = await listAuszugLines()
  if (!current.some((line) => line.id === id)) return { ok: false as const, error: "Проводка не найдена." }
  const lines = applyAuszugCategory(current, id, category)
  const written = await writeLines(lines)
  if (!written) return { ok: false as const, error: "Не удалось сохранить категорию." }
  return { ok: true as const }
}

async function writeLines(lines: AuszugLine[]) {
  const book = (await readBookObject()) ?? {}
  return writeBook(JSON.stringify({ ...book, uploadedAt: new Date().toISOString(), lines }, null, 2))
}

async function readBook() {
  const parsed = await readBookObject()
  return parsed ? JSON.stringify(parsed) : null
}

async function readBookObject(): Promise<Record<string, unknown> | null> {
  try {
    const body = await readDataText(NAME)
    const parsed: unknown = JSON.parse(body)
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : ""
    if (code === "ENOENT") return null
    if (error instanceof SyntaxError) return null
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

function safeName(name: string) {
  return name.replace(/[^\w.\-]+/g, "-").slice(0, 80) || "auszug"
}

function isLine(value: unknown): value is AuszugLine {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<AuszugLine>
  return (
    typeof row.id === "string" &&
    typeof row.date === "string" &&
    typeof row.amount === "number" &&
    typeof row.signed === "number" &&
    (row.direction === "in" || row.direction === "out") &&
    typeof row.counterparty === "string" &&
    typeof row.purpose === "string" &&
    (row.reference === undefined || typeof row.reference === "string") &&
    (row.private === undefined || typeof row.private === "boolean") &&
    (row.investment === undefined || typeof row.investment === "boolean") &&
    (row.printenExpense === undefined || typeof row.printenExpense === "boolean") &&
    (row.broetliExpense === undefined || typeof row.broetliExpense === "boolean") &&
    (row.softwareExpense === undefined || typeof row.softwareExpense === "boolean") &&
    (row.betriebsausgabeExpense === undefined || typeof row.betriebsausgabeExpense === "boolean") &&
    (row.storno === undefined || typeof row.storno === "boolean") &&
    (row.bank === undefined || row.bank === "commerzbank" || row.bank === "paypal" || row.bank === "first" || row.bank === "revolut") &&
    (row.column === undefined || row.column === "lieferung" || row.column === "garten" || row.column === "printen") &&
    (row.bankLabel === undefined || typeof row.bankLabel === "string")
  )
}
