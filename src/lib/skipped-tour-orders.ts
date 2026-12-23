import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("skipped-tour-orders.json")

export type SkippedTourOrders = {
  ids: string[]
  shopifyIds: string[]
}

export async function readSkippedTourOrders(): Promise<SkippedTourOrders> {
  const remote = await readStoredText("skipped-tour-orders.json")
  if (remote && remote.trim()) {
    try {
      return parseSkipped(JSON.parse(remote))
    } catch {
      // The stored file is unreadable. Fall through to the local copy.
    }
  }
  try {
    return parseSkipped(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return { ids: [], shopifyIds: [] }
  }
}

let writeQueue: Promise<boolean> = Promise.resolve(true)

export function writeSkippedTourOrder(id: string, shopifyId: string) {
  const run = writeQueue.then(() => writeSkippedNow(id, shopifyId))
  writeQueue = run.then(
    () => true,
    () => true,
  )
  return run
}

async function writeSkippedNow(id: string, shopifyId: string) {
  const current = await readSkippedTourOrders()
  const ids = new Set(current.ids)
  const shopifyIds = new Set(current.shopifyIds)
  ids.add(id)
  if (shopifyId) shopifyIds.add(shopifyId)
  const body = `${JSON.stringify({ ids: [...ids].sort(), shopifyIds: [...shopifyIds].sort() }, null, 2)}\n`
  const remoteOk = await writeDataText("skipped-tour-orders.json", body)
  if (!remoteOk) return false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
  } catch {
    // The phone reads the remote file. A local copy is only a fallback.
  }
  return true
}

function parseIds(value: unknown) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.flatMap((id) => {
    if (typeof id !== "string") return []
    const trimmed = id.trim()
    return trimmed ? [trimmed] : []
  }))].sort()
}

function parseSkipped(value: unknown): SkippedTourOrders {
  const record = value && typeof value === "object" && !Array.isArray(value)
    ? value as { ids?: unknown; shopifyIds?: unknown }
    : {}
  return { ids: parseIds(record.ids), shopifyIds: parseIds(record.shopifyIds) }
}
