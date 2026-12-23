import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("postal-shipments.json")

export async function readPostalIds(): Promise<string[]> {
  const remote = await readStoredText("postal-shipments.json")
  if (remote && remote.trim()) {
    try {
      return parseIds(JSON.parse(remote))
    } catch {
      // The stored file is unreadable. Fall through to the local copy.
    }
  }
  try {
    return parseIds(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return []
  }
}

let writeQueue: Promise<boolean> = Promise.resolve(true)

export function writePostalShipment(id: string, postal: boolean) {
  const run = writeQueue.then(() => writePostalShipmentNow(id, postal))
  writeQueue = run.then(
    () => true,
    () => true,
  )
  return run
}

async function writePostalShipmentNow(id: string, postal: boolean) {
  const ids = new Set(await readPostalIds())
  if (postal) ids.add(id)
  else ids.delete(id)
  const body = `${JSON.stringify({ ids: [...ids].sort() }, null, 2)}\n`
  const remoteOk = await writeDataText("postal-shipments.json", body)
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
  const ids = value && typeof value === "object" && !Array.isArray(value)
    ? (value as { ids?: unknown }).ids
    : []
  if (!Array.isArray(ids)) return []
  return [...new Set(ids.flatMap((id) => {
    if (typeof id !== "string") return []
    const trimmed = id.trim()
    return trimmed ? [trimmed] : []
  }))].sort()
}
