import { inflateRawSync } from "node:zlib"

import { isAmazonSettlementReport } from "./amazon-settlement-report.ts"
import { isAmazonTransactionCsv } from "./amazon-transaction-csv.ts"
import { expenseUploadKind } from "./printen-expense-file.ts"

export const FINANCE_FILE_MAX = 8 * 1024 * 1024
export const FINANCE_ZIP_MAX_UPLOAD = 256 * 1024 * 1024
export const FINANCE_ZIP_MAX_UNPACKED = 256 * 1024 * 1024
export const FINANCE_ZIP_MAX_FILES = 2000

export type FinanceZipKind = "receipt" | "auszug"

export type FinanceZipFile = {
  name: string
  bytes: Uint8Array
}

export function isFinanceZip(bytes: Uint8Array) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
}

export function financeZipTooBigError() {
  return `ZIP больше ${Math.round(FINANCE_ZIP_MAX_UPLOAD / (1024 * 1024))} МБ.`
}

export function unpackFinanceZip(bytes: Uint8Array, kind: FinanceZipKind): { ok: true; files: FinanceZipFile[] } | { ok: false; error: string } {
  const listed = listFinanceZip(bytes, kind)
  if (!listed.ok) return listed
  const files: FinanceZipFile[] = []
  for (const name of listed.files) {
    const file = readFinanceZipFile(bytes, name)
    if (!file) return { ok: false, error: "ZIP не распакован." }
    if (!allowedInside(file, kind)) continue
    files.push(file)
  }
  if (files.length === 0) return { ok: false, error: unsupported(kind) }
  return { ok: true, files }
}

export function listFinanceZip(bytes: Uint8Array, kind: FinanceZipKind): { ok: true; files: string[] } | { ok: false; error: string } {
  if (!isFinanceZip(bytes)) return { ok: false, error: "Нужен ZIP-архив." }
  if (bytes.byteLength > FINANCE_ZIP_MAX_UPLOAD) return { ok: false, error: financeZipTooBigError() }
  let listed: ZipListed[]
  try {
    listed = listZipEntries(bytes)
  } catch {
    return { ok: false, error: "ZIP не распакован." }
  }
  const files: string[] = []
  let unpacked = 0
  for (const entry of listed) {
    if (skipZipName(entry.name)) continue
    if (skipByName(entry.name, kind)) continue
    if (entry.size > FINANCE_FILE_MAX) return { ok: false, error: "Файл больше 8 МБ." }
    unpacked += entry.size
    if (unpacked > FINANCE_ZIP_MAX_UNPACKED) return { ok: false, error: `Распакованный ZIP больше лимита ${Math.round(FINANCE_ZIP_MAX_UNPACKED / (1024 * 1024))} МБ.` }
    if (!listedNameFits(entry.name, kind)) {
      const lower = entry.name.toLowerCase()
      const maybeAmazon = lower.endsWith(".csv") || (kind === "receipt" && (lower.endsWith(".txt") || lower.endsWith(".xml")))
      if (!maybeAmazon) continue
      let data: Uint8Array
      try {
        data = inflateListed(bytes, entry)
      } catch {
        return { ok: false, error: "ZIP не распакован." }
      }
      if (!allowedInside({ name: entry.name, bytes: data }, kind)) continue
    }
    files.push(entry.name)
    if (files.length > FINANCE_ZIP_MAX_FILES) return { ok: false, error: `В ZIP больше ${FINANCE_ZIP_MAX_FILES} файлов.` }
  }
  if (files.length === 0) return { ok: false, error: unsupported(kind) }
  return { ok: true, files }
}

export function readFinanceZipFile(bytes: Uint8Array, name: string): FinanceZipFile | null {
  try {
    const listed = listZipEntries(bytes)
    const entry = listed.find((item) => item.name === name) ?? uniqueZipBase(listed, name)
    if (!entry) return null
    return { name: entry.name, bytes: inflateListed(bytes, entry) }
  } catch {
    return null
  }
}

function uniqueZipBase(listed: ZipListed[], name: string) {
  const base = name.split("/").pop() ?? name
  if (!base) return null
  const matches = listed.filter((item) => (item.name.split("/").pop() ?? item.name) === base)
  return matches.length === 1 ? matches[0] : null
}

function unsupported(kind: FinanceZipKind) {
  return kind === "receipt" ? "В ZIP нужен PDF, JPEG или PNG." : "В ZIP нужен CSV, текст или PDF."
}

function listedNameFits(name: string, kind: FinanceZipKind) {
  const lower = name.toLowerCase()
  if (kind === "receipt") return lower.endsWith(".pdf") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png")
  return lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".pdf")
}

function allowedInside(entry: ZipEntry, kind: FinanceZipKind) {
  const name = entry.name.toLowerCase()
  if (kind === "receipt") {
    if (isAmazonTransactionCsv(entry.bytes) || isAmazonSettlementReport(entry.bytes)) return true
    const fileKind = expenseUploadKind(entry.bytes)
    return fileKind === "pdf" || fileKind === "jpeg" || fileKind === "png"
  }
  if (isAmazonTransactionCsv(entry.bytes) || isAmazonSettlementReport(entry.bytes)) return false
  if (name.endsWith(".csv") || name.endsWith(".txt")) return true
  return expenseUploadKind(entry.bytes) === "pdf"
}

function skipByName(name: string, kind: FinanceZipKind) {
  const lower = name.toLowerCase()
  if (lower.endsWith(".zip") || lower.endsWith(".docx")) return true
  if (kind === "auszug" && lower.endsWith(".xml")) return true
  if (kind === "auszug" && (lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".heic"))) return true
  return false
}

function skipZipName(name: string) {
  const base = name.split("/").pop() ?? name
  return name.endsWith("/") || name.startsWith("__MACOSX/") || base === ".DS_Store" || base.startsWith("._")
}

type ZipEntry = { name: string; bytes: Uint8Array }
type ZipListed = {
  name: string
  flags: number
  method: number
  compressedSize: number
  size: number
  localOffset: number
}

function listZipEntries(bytes: Uint8Array): ZipListed[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = findEnd(view, bytes.length)
  if (end < 0) throw new Error("zip")
  const count = view.getUint16(end + 10, true)
  if (count === 0xffff) throw new Error("zip")
  let offset = view.getUint32(end + 16, true)
  const files: ZipListed[] = []
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) throw new Error("zip")
    const flags = view.getUint16(offset + 8, true)
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const size = view.getUint32(offset + 24, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    if (name.includes("..") || name.startsWith("/") || name.startsWith("\\")) throw new Error("zip")
    if ((flags & 0x1) !== 0) throw new Error("zip")
    if (size > FINANCE_ZIP_MAX_UNPACKED + FINANCE_FILE_MAX) throw new Error("zip")
    files.push({ name, flags, method, compressedSize, size, localOffset })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return files
}

function inflateListed(bytes: Uint8Array, entry: ZipListed) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return readLocal(bytes, view, entry.localOffset, entry.method, entry.compressedSize, entry.size)
}

function readLocal(bytes: Uint8Array, view: DataView, offset: number, method: number, compressedSize: number, size: number) {
  if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) throw new Error("zip")
  const nameLength = view.getUint16(offset + 26, true)
  const extraLength = view.getUint16(offset + 28, true)
  const start = offset + 30 + nameLength + extraLength
  const compressed = bytes.subarray(start, start + compressedSize)
  if (compressed.byteLength !== compressedSize) throw new Error("zip")
  const data = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : null
  if (!data || data.byteLength !== size) throw new Error("zip")
  return data
}

function findEnd(view: DataView, length: number) {
  const min = Math.max(0, length - 22 - 65535)
  for (let offset = length - 22; offset >= min; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) return offset
  }
  return -1
}
