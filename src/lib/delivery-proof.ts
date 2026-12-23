import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { driverPreview, previewName } from "./data-scope.ts"
import { deliveryProofClientKey, deliveryProofFile, deliveryProofSrc } from "./delivery-proof-key.ts"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export { deliveryProofClientKey, deliveryProofFile, deliveryProofSrc }

const BUCKET = "delivery-proofs"
const LOCAL_DIR = localDataPath("delivery-proofs")
const DAY = /^\d{4}-\d{2}-\d{2}$/

export type DeliveryProof = {
  clientKey: string
  day: string
  takenAt: string
  src: string
}

export async function storeDeliveryProof(day: string, stopId: string, bytes: Uint8Array) {
  if (!DAY.test(day)) return { ok: false as const, error: "Некорректная дата" }
  const clientKey = deliveryProofClientKey(stopId)
  const file = deliveryProofFile(stopId)
  const src = deliveryProofSrc(stopId)
  if (!clientKey || !file || !src) return { ok: false as const, error: "Не указана остановка" }
  if (bytes.byteLength === 0 || bytes.byteLength > 1_500_000) {
    return { ok: false as const, error: "Фото слишком большое" }
  }
  const takenAt = new Date().toISOString()
  const localOk = await writeLocal(file, bytes)
  const remoteOk = await writeRemote(file, bytes)
  if (!localOk && !remoteOk) return { ok: false as const, error: "Не удалось сохранить фото" }
  await writeIndex(clientKey, { day, takenAt, file })
  return { ok: true as const, clientKey, day, takenAt, src } satisfies DeliveryProof & { ok: true }
}

export async function listDeliveryProofs(stopIds: string[]) {
  const index = await readIndex()
  const found: Record<string, DeliveryProof> = {}
  for (const stopId of stopIds) {
    const clientKey = deliveryProofClientKey(stopId)
    const src = deliveryProofSrc(stopId)
    if (!clientKey || !src) continue
    const row = index[clientKey]
    const bytes = row ? await readDeliveryProof(stopId) : await readDeliveryProof(stopId)
    if (!bytes) continue
    found[stopId] = {
      clientKey,
      day: row?.day ?? "",
      takenAt: row?.takenAt ?? "",
      src,
    }
  }
  return found
}

export async function readDeliveryProof(stopId: string) {
  const file = deliveryProofFile(stopId)
  if (!file) return null
  const local = await readLocal(file)
  if (local) return local
  return readRemote(file)
}

type IndexRow = { day: string; takenAt: string; file: string }
type Index = Record<string, IndexRow>

async function writeIndex(clientKey: string, row: IndexRow) {
  const index = await readIndex()
  index[clientKey] = row
  const body = `${JSON.stringify(index, null, 2)}\n`
  try {
    await mkdir(LOCAL_DIR, { recursive: true })
    await writeFile(path.join(LOCAL_DIR, "index.json"), body)
  } catch {
    // The photo file is already stored.
  }
  await writeRemote("index.json", new TextEncoder().encode(body), "application/json")
}

async function readIndex(): Promise<Index> {
  const local = await readLocal("index.json")
  const remote = local ? null : await readRemote("index.json")
  const raw = local ?? remote
  if (!raw) return {}
  try {
    const parsed = JSON.parse(new TextDecoder().decode(raw)) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return parsed as Index
  } catch {
    return {}
  }
}

async function writeLocal(name: string, bytes: Uint8Array) {
  try {
    await mkdir(LOCAL_DIR, { recursive: true })
    await writeFile(path.join(LOCAL_DIR, name), bytes)
    return true
  } catch {
    return false
  }
}

async function readLocal(name: string) {
  try {
    return new Uint8Array(await readFile(path.join(LOCAL_DIR, name)))
  } catch {
    return null
  }
}

function storage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return { url, key }
}

function storageHeaders(key: string, contentType?: string): HeadersInit {
  return {
    authorization: `Bearer ${key}`,
    apikey: key,
    ...(contentType ? { "content-type": contentType } : {}),
  }
}

let bucketReady: Promise<boolean> | null = null

function ensureBucket(url: string, key: string) {
  if (!bucketReady) {
    bucketReady = fetch(`${url}/storage/v1/bucket`, {
      method: "POST",
      headers: storageHeaders(key, "application/json"),
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.ok || response.status === 409) return true
        const text = await response.text().catch(() => "")
        if (/already exists|duplicate/i.test(text)) return true
        console.error("[delivery-proofs] bucket", response.status)
        return false
      })
      .catch(() => false)
      .then((ok) => {
        if (!ok) bucketReady = null
        return ok
      })
  }
  return bucketReady
}

async function readRemote(name: string) {
  const cfg = storage()
  if (!cfg || !(await ensureBucket(cfg.url, cfg.key))) return null
  const object = driverPreview() ? previewName(name) : name
  try {
    const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${object}`, {
      headers: storageHeaders(cfg.key),
      cache: "no-store",
    })
    if (response.ok) return new Uint8Array(await response.arrayBuffer())
    if (!driverPreview() || object === name) return null
    const prod = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${name}`, {
      headers: storageHeaders(cfg.key),
      cache: "no-store",
    })
    if (!prod.ok) return null
    return new Uint8Array(await prod.arrayBuffer())
  } catch {
    return null
  }
}

async function writeRemote(name: string, bytes: Uint8Array, contentType = "image/jpeg") {
  const cfg = storage()
  if (!cfg || !(await ensureBucket(cfg.url, cfg.key))) return false
  const object = driverPreview() ? previewName(name) : name
  try {
    const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${object}`, {
      method: "POST",
      headers: {
        ...storageHeaders(cfg.key, contentType),
        "x-upsert": "true",
      },
      body: Buffer.from(bytes),
      cache: "no-store",
    })
    if (!response.ok) {
      console.error("[delivery-proofs] save", response.status)
      return false
    }
    return true
  } catch {
    return false
  }
}
