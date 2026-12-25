import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { randomUUID } from "node:crypto"

import { FINANCE_ZIP_CHUNK, assembleFinanceZipChunks, financeZipChunkCount, splitFinanceZipChunks } from "./finance-zip-chunks.ts"
import { FINANCE_ZIP_MAX_UPLOAD, financeZipTooBigError, isFinanceZip, readFinanceZipFile, type FinanceZipFile } from "./finance-zip.ts"
import { readStoredBytes, readStoredText, writeDataText, writeStoredBytes } from "./stored-json.ts"

const ROOT = path.join(tmpdir(), "dm-finance-zip")
const KEEP = path.join(tmpdir(), "dm-finance-zip-keep")
const TTL_MS = 12 * 60 * 60 * 1000
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const assembledCache = new Map<string, Uint8Array>()
const receiptFileCache = new Map<string, FinanceZipFile>()

export async function storeFinanceZipUpload(name: string, bytes: Uint8Array) {
  const started = await beginFinanceZipUpload(bytes.byteLength, name.toLowerCase().endsWith(".zip") ? name : `${name}.zip`)
  if (!started.ok) return started
  const chunks = splitFinanceZipChunks(bytes)
  for (let index = 0; index < chunks.length; index += 1) {
    const written = await writeFinanceZipChunk(started.id, index, chunks[index]!)
    if (!written.ok) return written
  }
  assembledCache.set(started.id, bytes)
  return started
}

export async function storeFinanceHeldReceipt(name: string, bytes: Uint8Array) {
  if (!Number.isFinite(bytes.byteLength) || bytes.byteLength <= 0) return { ok: false as const, error: "Выберите PDF, JPEG или PNG." }
  if (bytes.byteLength > 8 * 1024 * 1024) return { ok: false as const, error: "Файл больше 8 МБ." }
  await sweepFinanceZipUploads()
  const id = randomUUID()
  const meta = { size: bytes.byteLength, name: name.slice(0, 180), chunks: 1, created: Date.now(), entry: name.slice(0, 180) }
  await mkdir(uploadDir(id), { recursive: true })
  await mkdir(keepDir(id), { recursive: true })
  await writeFile(path.join(uploadDir(id), "meta.json"), JSON.stringify(meta))
  await writeFile(path.join(keepDir(id), "meta.json"), JSON.stringify(meta))
  await writeFile(path.join(uploadDir(id), "0.part"), bytes)
  await writeFile(path.join(keepDir(id), "0.part"), bytes)
  const remoteMeta = await writeDataText(remoteName(id, "meta.json"), JSON.stringify(meta))
  const remoteChunk = await writeStoredBytes(remoteName(id, "0.part"), bytes, "application/octet-stream")
  if (remoteStoreRequired() && (!remoteMeta || !remoteChunk)) return { ok: false as const, error: "Чек не сохранён. Выберите файл ещё раз." }
  assembledCache.set(id, bytes)
  return { ok: true as const, id }
}

export async function readFinanceZipReceiptFile(id: string, entry: string) {
  const key = `${id}:${entry}`
  const cached = receiptFileCache.get(key)
  if (cached) return cached
  const bytes = await readFinanceZipUpload(id)
  if (!bytes) return null
  const meta = await readMeta(id)
  const file = isFinanceZip(bytes)
    ? readFinanceZipFile(bytes, entry)
    : !entry || entry === meta?.name || entry === meta?.entry
      ? { name: meta?.entry || meta?.name || entry || "receipt", bytes }
      : null
  if (!file) return null
  receiptFileCache.set(key, file)
  return file
}

export async function beginFinanceZipUpload(size: number, name: string) {
  if (!Number.isFinite(size) || size <= 0) return { ok: false as const, error: "Выберите ZIP-архив." }
  if (size > FINANCE_ZIP_MAX_UPLOAD) return { ok: false as const, error: financeZipTooBigError() }
  if (!name.toLowerCase().endsWith(".zip")) return { ok: false as const, error: "Нужен ZIP-архив." }
  await sweepFinanceZipUploads()
  const id = randomUUID()
  const dir = uploadDir(id)
  const meta = { size, name: name.slice(0, 180), chunks: financeZipChunkCount(size), created: Date.now() }
  await mkdir(dir, { recursive: true })
  await mkdir(keepDir(id), { recursive: true })
  await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta))
  await writeFile(path.join(keepDir(id), "meta.json"), JSON.stringify(meta))
  const remote = await writeDataText(remoteName(id, "meta.json"), JSON.stringify(meta))
  if (remoteStoreRequired() && !remote) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
  return { ok: true as const, id }
}

export async function writeFinanceZipChunk(id: string, index: number, bytes: Uint8Array) {
  const meta = await readMeta(id)
  if (!meta) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
  if (!Number.isInteger(index) || index < 0 || index >= meta.chunks) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
  if (bytes.byteLength === 0 || bytes.byteLength > FINANCE_ZIP_CHUNK) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
  await mkdir(uploadDir(id), { recursive: true })
  await mkdir(keepDir(id), { recursive: true })
  await writeFile(path.join(uploadDir(id), `${index}.part`), bytes)
  await writeFile(path.join(keepDir(id), `${index}.part`), bytes)
  const remote = await writeStoredBytes(remoteName(id, `${index}.part`), bytes, "application/octet-stream")
  if (remoteStoreRequired() && !remote) return { ok: false as const, error: "ZIP не собран. Выберите файл ещё раз." }
  return { ok: true as const }
}

function remoteStoreRequired() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY))
}

export async function readFinanceZipUpload(id: string) {
  const cached = assembledCache.get(id)
  if (cached) return cached
  const meta = await readMeta(id)
  if (!meta) return null
  const chunks = (await readChunkSet(uploadDir(id), meta.chunks)) ?? (await readChunkSet(keepDir(id), meta.chunks)) ?? (await readRemoteChunks(id, meta.chunks))
  if (!chunks) return null
  const assembled = assembleFinanceZipChunks(chunks)
  if (!assembled || assembled.byteLength !== meta.size) return null
  assembledCache.set(id, assembled)
  return assembled
}

export async function forgetLocalFinanceZipUpload(id: string) {
  assembledCache.delete(id)
  for (const key of [...receiptFileCache.keys()]) {
    if (key.startsWith(`${id}:`)) receiptFileCache.delete(key)
  }
  await rm(uploadDir(id), { recursive: true, force: true })
}

async function readMeta(id: string) {
  if (!ID.test(id)) return null
  const local = await readMetaFile(path.join(uploadDir(id), "meta.json"))
  if (local) return local
  const kept = await readMetaFile(path.join(keepDir(id), "meta.json"))
  if (kept) return kept
  const remote = await readStoredText(remoteName(id, "meta.json"))
  return remote ? parseMeta(remote) : null
}

async function readMetaFile(file: string) {
  try {
    return parseMeta(await readFile(file, "utf8"))
  } catch {
    return null
  }
}

function parseMeta(raw: string) {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return null
    const size = "size" in parsed ? Number(parsed.size) : NaN
    const chunks = "chunks" in parsed ? Number(parsed.chunks) : NaN
    const created = "created" in parsed ? Number(parsed.created) : NaN
    if (!Number.isFinite(size) || !Number.isInteger(chunks) || chunks < 1) return null
    if (Number.isFinite(created) && Date.now() - created > TTL_MS) return null
    const name = "name" in parsed && typeof parsed.name === "string" ? parsed.name : ""
    const entry = "entry" in parsed && typeof parsed.entry === "string" ? parsed.entry : name
    return { size, chunks, name, entry }
  } catch {
    return null
  }
}

async function readChunkSet(dir: string, count: number) {
  const chunks: Uint8Array[] = []
  for (let index = 0; index < count; index += 1) {
    try {
      chunks.push(new Uint8Array(await readFile(path.join(dir, `${index}.part`))))
    } catch {
      return null
    }
  }
  return chunks
}

async function readRemoteChunks(id: string, count: number) {
  const chunks: Uint8Array[] = []
  for (let index = 0; index < count; index += 1) {
    const bytes = await readStoredBytes(remoteName(id, `${index}.part`))
    if (!bytes) return null
    chunks.push(bytes)
  }
  return chunks
}

async function sweepFinanceZipUploads() {
  try {
    const names = await readdir(ROOT)
    const now = Date.now()
    for (const name of names) {
      if (!ID.test(name)) continue
      try {
        const info = await stat(path.join(ROOT, name))
        if (now - info.mtimeMs > TTL_MS) {
          await rm(path.join(ROOT, name), { recursive: true, force: true })
          await rm(path.join(KEEP, name), { recursive: true, force: true })
        }
      } catch {
        continue
      }
    }
  } catch {
    return
  }
}

function uploadDir(id: string) {
  return path.join(ROOT, id)
}

function keepDir(id: string) {
  return path.join(KEEP, id)
}

function remoteName(id: string, file: string) {
  return `finance-zip/${id}/${file}`
}
