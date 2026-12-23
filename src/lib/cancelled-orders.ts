import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("cancelled-orders.json")

export type CancelledOrders = {
  ids: string[]
  shopifyIds: string[]
}

export async function readCancelledOrders(): Promise<CancelledOrders> {
  const remote = await readStoredText("cancelled-orders.json")
  if (remote && remote.trim()) {
    try {
      return parseCancelled(JSON.parse(remote))
    } catch {
      // The stored file is unreadable. Fall through to the local copy.
    }
  }
  try {
    return parseCancelled(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return { ids: [], shopifyIds: [] }
  }
}

let writeQueue: Promise<boolean> = Promise.resolve(true)

export function writeCancelledOrder(id: string, shopifyId: string, cancelled: boolean) {
  const run = writeQueue.then(() => writeCancelledNow(id, shopifyId, cancelled))
  writeQueue = run.then(
    () => true,
    () => true,
  )
  return run
}

async function writeCancelledNow(id: string, shopifyId: string, cancelled: boolean) {
  const current = await readCancelledOrders()
  const ids = new Set(current.ids)
  const shopifyIds = new Set(current.shopifyIds)
  if (cancelled) {
    ids.add(id)
    if (shopifyId) shopifyIds.add(shopifyId)
  } else {
    ids.delete(id)
    if (shopifyId) shopifyIds.delete(shopifyId)
  }
  const body = `${JSON.stringify({ ids: [...ids].sort(), shopifyIds: [...shopifyIds].sort() }, null, 2)}\n`
  const remoteOk = await writeDataText("cancelled-orders.json", body)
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

function parseCancelled(value: unknown): CancelledOrders {
  const record = value && typeof value === "object" && !Array.isArray(value)
    ? value as { ids?: unknown; shopifyIds?: unknown }
    : {}
  return { ids: parseIds(record.ids), shopifyIds: parseIds(record.shopifyIds) }
}
