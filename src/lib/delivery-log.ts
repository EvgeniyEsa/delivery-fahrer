import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { driverPreview, previewName } from "@/lib/data-scope"
import { keptDeliveryTime } from "@/lib/driver-time"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("delivery-log.json")
const BUCKET = "delivery-log"
const OBJECT = "times.json"

type Log = Record<string, string>

const REMEMBER_MS = 20_000
let remembered: { log: Log; at: number } | null = null

export async function listDeliveryTimes() {
  if (remembered && Date.now() - remembered.at < REMEMBER_MS) {
    return new Map(Object.entries(remembered.log))
  }

  const [remote, local] = await Promise.all([readRemote(), readLocal()])
  const merged = merge(remote, local)
  remembered = { log: merged, at: Date.now() }
  if (remoteBehind(remote, merged)) void writeRemote(merged)
  return new Map(Object.entries(merged))
}

export async function recordDeliveryTime(id: string, at = "") {
  const stopId = id.trim()
  if (!stopId) return { ok: false as const, error: "Не указана остановка" }

  const localLog = await readLocal()
  const remoteLog =
    remembered && Date.now() - remembered.at < REMEMBER_MS ? remembered.log : await readRemote()
  const records = merge(remoteLog, localLog)
  const deliveredAt = keptDeliveryTime(records[stopId], at)
  if (records[stopId] === deliveredAt) return { ok: true as const, deliveredAt }

  records[stopId] = deliveredAt
  const localOk = await writeLocal(records)
  const remote = await writeRemote(records)
  if (remote === true || (remote === "нет ключа" && localOk)) {
    remembered = { log: records, at: Date.now() }
    return { ok: true as const, deliveredAt }
  }
  if (localOk) remembered = { log: records, at: Date.now() }
  return {
    ok: false as const,
    error: `Не удалось сохранить время доставки${remote ? ` (${remote})` : ""}`,
  }
}

function merge(remote: Log, local: Log): Log {
  const records = { ...remote }
  for (const [id, time] of Object.entries(local)) {
    const current = records[id]
    if (!current || time < current) records[id] = time
  }
  return records
}

function remoteBehind(remote: Log, merged: Log) {
  return Object.entries(merged).some(([id, time]) => remote[id] !== time)
}

async function readLocal(): Promise<Log> {
  try {
    return parseLog(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return {}
  }
}

async function writeLocal(records: Log) {
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, `${JSON.stringify(records, null, 2)}\n`)
    return true
  } catch {
    return false
  }
}

function storage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return { url, key }
}

function storageHeaders(key: string, json = false): HeadersInit {
  return {
    authorization: `Bearer ${key}`,
    apikey: key,
    ...(json ? { "content-type": "application/json" } : {}),
  }
}

let bucketReady: Promise<boolean> | null = null

function ensureBucket(url: string, key: string) {
  if (!bucketReady) {
    bucketReady = fetch(`${url}/storage/v1/bucket`, {
      method: "POST",
      headers: storageHeaders(key, true),
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.ok || response.status === 409) return true
        const text = await response.text().catch(() => "")
        // Supabase answers "already exists" with HTTP 400, not 409.
        if (/already exists|duplicate/i.test(text)) return true
        console.error("[delivery-log] bucket", response.status)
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

async function readObject(name: string): Promise<Log> {
  const cfg = storage()
  if (!cfg || !(await ensureBucket(cfg.url, cfg.key))) return {}
  try {
    const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${name}`, {
      headers: storageHeaders(cfg.key),
      cache: "no-store",
    })
    if (!response.ok) return {}
    return parseLog(JSON.parse(await response.text()))
  } catch {
    return {}
  }
}

async function readRemote(): Promise<Log> {
  const prod = await readObject(OBJECT)
  if (!driverPreview()) return prod
  return merge(prod, await readObject(previewName(OBJECT)))
}

async function writeRemote(records: Log) {
  const cfg = storage()
  if (!cfg) return "нет ключа"
  if (!(await ensureBucket(cfg.url, cfg.key))) return "хранилище недоступно"
  const name = previewName(OBJECT)
  let body = records
  if (driverPreview()) {
    const prod = await readObject(OBJECT)
    const extra: Log = {}
    for (const [id, time] of Object.entries(records)) {
      if (prod[id] !== time) extra[id] = time
    }
    body = extra
  }
  try {
    const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: {
        ...storageHeaders(cfg.key, true),
        "x-upsert": "true",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    })
    if (!response.ok) {
      console.error("[delivery-log] save", response.status)
      return String(response.status)
    }
    return true
  } catch {
    return "сеть"
  }
}

function parseLog(parsed: unknown): Log {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, string] =>
        typeof entry[0] === "string" &&
        !entry[0].startsWith("__") &&
        typeof entry[1] === "string",
    ),
  )
}
