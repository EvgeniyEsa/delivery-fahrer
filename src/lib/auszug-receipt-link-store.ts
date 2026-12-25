import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { dropAuszugReceiptLinks, type AuszugReceiptLinks } from "./auszug-receipt-link.ts"
import { localDataPath } from "./local-data-dir.ts"
import { readStoredText, writeDataText } from "./stored-json.ts"

const NAME = "auszug-receipt-links.json"
const FILE = localDataPath(NAME)

export async function listAuszugReceiptLinks(): Promise<AuszugReceiptLinks> {
  const body = await readLinks()
  if (!body) return {}
  try {
    return parseLinks(JSON.parse(body))
  } catch {
    return {}
  }
}

export async function saveAuszugReceiptLink(lineId: string, receiptId: string) {
  if (!lineId || !receiptId) return { ok: false as const, error: "Проводка или чек не указан." }
  const current = await listAuszugReceiptLinks()
  const next = { ...current, [lineId]: receiptId }
  const written = await writeLinks(next)
  if (!written) return { ok: false as const, error: "Не удалось привязать документ." }
  return { ok: true as const }
}

export async function dropAuszugReceiptLinksForReceipts(receiptIds: readonly string[]) {
  const current = await listAuszugReceiptLinks()
  const next = dropAuszugReceiptLinks(current, receiptIds)
  if (Object.keys(next).length === Object.keys(current).length) return
  await writeLinks(next)
}

async function readLinks() {
  const remote = await readStoredText(NAME)
  if (remote != null) {
    try {
      await mkdir(path.dirname(FILE), { recursive: true })
      await writeFile(FILE, remote)
    } catch {
      // The durable copy is the remote file.
    }
    return remote
  }
  try {
    return await readFile(FILE, "utf8")
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : ""
    if (code === "ENOENT") return null
    throw error
  }
}

async function writeLinks(links: AuszugReceiptLinks) {
  const body = `${JSON.stringify(links, null, 2)}\n`
  const remote = await writeDataText(NAME, body)
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return remote || local
}

function parseLinks(value: unknown): AuszugReceiptLinks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const links: AuszugReceiptLinks = {}
  for (const [lineId, receiptId] of Object.entries(value as Record<string, unknown>)) {
    if (lineId && typeof receiptId === "string" && receiptId) links[lineId] = receiptId
  }
  return links
}
