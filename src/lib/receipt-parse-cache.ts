import { mkdirSync, readFileSync, writeFileSync } from "node:fs"

import { readStoredText, writeDataText } from "./stored-json.ts"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const NAME = "receipt-parse-cache.json"
const FILE = localDataPath(NAME)

export type ReceiptParseCache = Record<string, string>

export async function readReceiptParseCache(): Promise<ReceiptParseCache> {
  const local = readLocalCache()
  if (local) return local
  try {
    const remote = await readStoredText(NAME)
    if (!remote) return {}
    return parseCache(JSON.parse(remote))
  } catch {
    return {}
  }
}

export async function writeReceiptParseCache(cache: ReceiptParseCache) {
  const body = `${JSON.stringify(cache)}\n`
  try {
    mkdirSync(localDataDir(), { recursive: true })
    writeFileSync(FILE, body)
  } catch {
    // Railway keeps the durable copy in app-data.
  }
  await writeDataText(NAME, body)
}

export async function rememberReceiptParse(id: string, text: string) {
  const key = id.split(":")[0] ?? id
  if (!key || !text.trim()) return
  const cache = await readReceiptParseCache()
  if (cache[key] === text) return
  cache[key] = text
  await writeReceiptParseCache(cache)
}

function readLocalCache(): ReceiptParseCache | null {
  try {
    return parseCache(JSON.parse(readFileSync(FILE, "utf8")))
  } catch {
    return null
  }
}

function parseCache(value: unknown): ReceiptParseCache {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const cache: ReceiptParseCache = {}
  for (const [id, text] of Object.entries(value as Record<string, unknown>)) {
    if (typeof text === "string" && text.trim()) cache[id] = text
  }
  return cache
}
