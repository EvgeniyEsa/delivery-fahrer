import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const BUCKET = "driver-fuel"
const LOCAL_DIR = localDataPath("driver-fuel")
const DAY = /^\d{4}-\d{2}-\d{2}$/

export async function storeMeterPhoto(day: string, which: "start" | "end", bytes: Uint8Array) {
  if (!DAY.test(day)) return false
  if (which !== "start" && which !== "end") return false
  if (bytes.byteLength === 0 || bytes.byteLength > 1_500_000) return false
  const name = `${day}-${which}.jpg`
  const localOk = await writeNamed(name, bytes)
  const remoteOk = await writeRemoteNamed(name, bytes)
  return localOk || remoteOk
}

export async function storeFuelPhoto(day: string, bytes: Uint8Array) {
  if (!DAY.test(day)) return false
  if (bytes.byteLength === 0 || bytes.byteLength > 1_500_000) return false
  if (await localExists(day)) return true
  const localOk = await writeLocal(day, bytes)
  const remoteOk = await writeRemote(day, bytes)
  return localOk || remoteOk
}

export async function fuelPhotoExists(day: string) {
  if (!DAY.test(day)) return false
  if (await localExists(day)) return true
  return (await readRemote(day)) != null
}

export async function readFuelPhoto(day: string) {
  if (!DAY.test(day)) return null
  const local = await readLocal(day)
  if (local) return local
  return readRemote(day)
}

async function localExists(day: string) {
  return (await readLocal(day)) != null
}

async function readLocal(day: string) {
  try {
    return await readFile(filePath(day))
  } catch {
    return null
  }
}

async function writeNamed(name: string, bytes: Uint8Array) {
  try {
    await mkdir(LOCAL_DIR, { recursive: true })
    await writeFile(path.join(LOCAL_DIR, name), bytes)
    return true
  } catch {
    return false
  }
}

async function writeLocal(day: string, bytes: Uint8Array) {
  try {
    await mkdir(LOCAL_DIR, { recursive: true })
    await writeFile(filePath(day), bytes, { flag: "wx" })
    return true
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : ""
    return code === "EEXIST"
  }
}

function filePath(day: string) {
  return path.join(LOCAL_DIR, `${day}.jpg`)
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
        console.error("[driver-fuel] bucket", response.status)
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

async function readRemote(day: string) {
  const cfg = storage()
  if (!cfg || !(await ensureBucket(cfg.url, cfg.key))) return null
  try {
    const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${day}.jpg`, {
      headers: storageHeaders(cfg.key),
      cache: "no-store",
    })
    if (!response.ok) return null
    return new Uint8Array(await response.arrayBuffer())
  } catch {
    return null
  }
}

async function writeRemoteNamed(name: string, bytes: Uint8Array) {
  const cfg = storage()
  if (!cfg || !(await ensureBucket(cfg.url, cfg.key))) return false
  try {
    const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: storageHeaders(cfg.key, "image/jpeg"),
      body: Buffer.from(bytes),
      cache: "no-store",
    })
    if (response.ok || response.status === 409) return true
    const text = await response.text().catch(() => "")
    if (/already exists|duplicate/i.test(text)) return true
    console.error("[driver-fuel] meter", response.status)
    return false
  } catch {
    return false
  }
}

async function writeRemote(day: string, bytes: Uint8Array) {
  const cfg = storage()
  if (!cfg || !(await ensureBucket(cfg.url, cfg.key))) return false
  try {
    const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${day}.jpg`, {
      method: "POST",
      headers: storageHeaders(cfg.key, "image/jpeg"),
      body: Buffer.from(bytes),
      cache: "no-store",
    })
    if (response.ok) return true
    const text = await response.text().catch(() => "")
    if (response.status === 409 || /already exists|duplicate/i.test(text)) return true
    console.error("[driver-fuel] save", response.status)
    return false
  } catch {
    return false
  }
}
