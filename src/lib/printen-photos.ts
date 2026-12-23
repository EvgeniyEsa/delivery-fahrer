import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredBytes, readStoredText, writeDataText, writeStoredBytes } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const OBJECT = "printen-photos.json"
const FILE = localDataPath("printen-photos.json")
const DIR = localDataPath("printen-photos")
const MAX_BYTES = 8_000_000

export type PrintenPhotoType = "image/jpeg" | "image/png" | "image/webp"

type PhotoRecord = {
  party: string
  item: string
  type: PrintenPhotoType
  updatedAt: string
}

type Store = {
  updatedAt: string
  photos: PhotoRecord[]
}

export function printenPhotoKey(party: string, item: string) {
  return `${party}\u0000${item}`
}

export function printenImageType(bytes: Uint8Array): PrintenPhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png"
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp"
  }
  return null
}

export async function listPrintenPhotoStamps() {
  const store = await readStore()
  const stamps: Record<string, string> = {}
  for (const photo of store?.photos ?? []) stamps[printenPhotoKey(photo.party, photo.item)] = photo.updatedAt
  return stamps
}

export async function renamePrintenPhoto(party: string, from: string, to: string) {
  if (from === to) return true
  const store = await readStore()
  const current = store?.photos.find((entry) => entry.party === party && entry.item === from)
  if (!current || !store) return true
  if (store.photos.some((entry) => entry.party === party && entry.item === to)) {
    return writeStore({
      updatedAt: new Date().toISOString(),
      photos: store.photos.filter((entry) => entry.party !== party || entry.item !== from),
    })
  }
  const photo = await readPrintenPhoto(party, from)
  if (!photo) return true
  const saved = await savePrintenPhoto(party, to, photo.bytes)
  if (!saved.ok) return false
  const fresh = await readStore()
  if (!fresh) return false
  return writeStore({
    updatedAt: new Date().toISOString(),
    photos: fresh.photos.filter((entry) => entry.party !== party || entry.item !== from),
  })
}

export async function readPrintenPhoto(party: string, item: string) {
  const store = await readStore()
  const photo = store?.photos.find((entry) => entry.party === party && entry.item === item)
  if (!photo) return null
  const id = await photoId(party, item)
  const local = await readLocalBytes(id)
  const bytes = local ?? (await readStoredBytes(`printen-photos/${id}`))
  if (!bytes || bytes.byteLength === 0) return null
  return { bytes, type: photo.type }
}

export async function savePrintenPhoto(party: string, item: string, bytes: Uint8Array) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return { ok: false as const, error: "size" as const }
  const type = printenImageType(bytes)
  if (!type) return { ok: false as const, error: "type" as const }
  const id = await photoId(party, item)
  const written = await writeBytes(id, bytes, type)
  if (!written) return { ok: false as const, error: "save" as const }
  const store = (await readStore()) ?? { updatedAt: "", photos: [] }
  const updatedAt = new Date().toISOString()
  const next = store.photos.filter((entry) => entry.party !== party || entry.item !== item)
  next.push({ party, item, type, updatedAt })
  const saved = await writeStore({ updatedAt, photos: next })
  if (!saved) return { ok: false as const, error: "save" as const }
  return { ok: true as const, updatedAt }
}

async function photoId(party: string, item: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(printenPhotoKey(party, item)))
  return Buffer.from(digest).toString("hex").slice(0, 40)
}

async function readStore(): Promise<Store | null> {
  const [local, remote] = await Promise.all([readLocalStore(), readRemoteStore()])
  if (!local) return remote
  if (!remote) return local
  return remote.updatedAt > local.updatedAt ? remote : local
}

async function readLocalStore(): Promise<Store | null> {
  try {
    return parseStore(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return null
  }
}

async function readRemoteStore(): Promise<Store | null> {
  try {
    const text = await readStoredText(OBJECT)
    return text ? parseStore(JSON.parse(text)) : null
  } catch {
    return null
  }
}

async function writeStore(store: Store) {
  const body = `${JSON.stringify(store, null, 2)}\n`
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  const remote = await writeDataText(OBJECT, body)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}

async function readLocalBytes(id: string) {
  try {
    return new Uint8Array(await readFile(path.join(DIR, id)))
  } catch {
    return null
  }
}

async function writeBytes(id: string, bytes: Uint8Array, type: string) {
  let local = false
  try {
    await mkdir(DIR, { recursive: true })
    await writeFile(path.join(DIR, id), bytes)
    local = true
  } catch {
    local = false
  }
  const remote = await writeStoredBytes(`printen-photos/${id}`, bytes, type)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}

function parseStore(value: unknown): Store | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as { updatedAt?: unknown; photos?: unknown }
  if (typeof record.updatedAt !== "string" || !Array.isArray(record.photos)) return null
  const photos = record.photos.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const photo = item as Partial<PhotoRecord>
    if (typeof photo.party !== "string" || typeof photo.item !== "string" || typeof photo.updatedAt !== "string") return []
    if (photo.type !== "image/jpeg" && photo.type !== "image/png" && photo.type !== "image/webp") return []
    return [{ party: photo.party, item: photo.item, type: photo.type, updatedAt: photo.updatedAt }]
  })
  return { updatedAt: record.updatedAt, photos }
}
