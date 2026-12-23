import { inflateRawSync } from "node:zlib"

import { expenseUploadKind } from "./printen-expense-file.ts"

export const FINANCE_FILE_MAX = 8 * 1024 * 1024
export const FINANCE_ZIP_MAX_UPLOAD = 32 * 1024 * 1024
export const FINANCE_ZIP_MAX_UNPACKED = 32 * 1024 * 1024
export const FINANCE_ZIP_MAX_FILES = 20

export type FinanceZipKind = "receipt" | "auszug"

export type FinanceZipFile = {
  name: string
  bytes: Uint8Array
}

export function isFinanceZip(bytes: Uint8Array) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
}

export function unpackFinanceZip(bytes: Uint8Array, kind: FinanceZipKind): { ok: true; files: FinanceZipFile[] } | { ok: false; error: string } {
  if (!isFinanceZip(bytes)) return { ok: false, error: "Нужен ZIP-архив." }
  if (bytes.byteLength > FINANCE_ZIP_MAX_UPLOAD) return { ok: false, error: "ZIP больше 32 МБ." }
  let entries: ZipEntry[]
  try {
    entries = readZipEntries(bytes)
  } catch {
    return { ok: false, error: "ZIP не распакован." }
  }
  const files: FinanceZipFile[] = []
  let unpacked = 0
  for (const entry of entries) {
    if (skipZipName(entry.name)) continue
    if (entry.name.toLowerCase().endsWith(".zip")) return { ok: false, error: unsupported(kind) }
    if (entry.bytes.byteLength > FINANCE_FILE_MAX) return { ok: false, error: "Файл больше 8 МБ." }
    unpacked += entry.bytes.byteLength
    if (unpacked > FINANCE_ZIP_MAX_UNPACKED) return { ok: false, error: "Распакованный ZIP больше лимита 32 МБ." }
    if (!allowedInside(entry, kind)) return { ok: false, error: unsupported(kind) }
    files.push({ name: entry.name, bytes: entry.bytes })
    if (files.length > FINANCE_ZIP_MAX_FILES) return { ok: false, error: "В ZIP больше 20 файлов." }
  }
  if (files.length === 0) return { ok: false, error: unsupported(kind) }
  return { ok: true, files }
}

function unsupported(kind: FinanceZipKind) {
  return kind === "receipt" ? "В ZIP нужен PDF, JPEG или PNG." : "В ZIP нужен CSV, текст или PDF."
}

function allowedInside(entry: ZipEntry, kind: FinanceZipKind) {
  const name = entry.name.toLowerCase()
  if (kind === "receipt") {
    const fileKind = expenseUploadKind(entry.bytes)
    return fileKind === "pdf" || fileKind === "jpeg" || fileKind === "png"
  }
  if (name.endsWith(".csv") || name.endsWith(".txt")) return true
  return expenseUploadKind(entry.bytes) === "pdf"
}

function skipZipName(name: string) {
  const base = name.split("/").pop() ?? name
  return name.endsWith("/") || name.startsWith("__MACOSX/") || base === ".DS_Store" || base.startsWith("._")
}

type ZipEntry = { name: string; bytes: Uint8Array }

function readZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = findEnd(view, bytes.length)
  if (end < 0) throw new Error("zip")
  const count = view.getUint16(end + 10, true)
  let offset = view.getUint32(end + 16, true)
  const files: ZipEntry[] = []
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
    files.push({ name, bytes: readLocal(bytes, view, localOffset, method, compressedSize, size) })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return files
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
