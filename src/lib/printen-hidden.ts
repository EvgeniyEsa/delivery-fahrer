import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { samePrintenItem } from "@/lib/printen-ledger"
import { LEDGER_PARTIES } from "@/lib/printen-ledger-types"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export type HiddenPrinten = {
  party: string
  item: string
}

const FILE = localDataPath("printen-hidden.json")
const OBJECT = "printen-hidden.json"

type Store = {
  updatedAt: string
  hidden: HiddenPrinten[]
}

export function printenIsHidden(party: string, item: string, hidden: readonly HiddenPrinten[]) {
  return hidden.some((row) => row.party === party && samePrintenItem(row.item, item))
}

export function omitHiddenPrinten<T extends { party: string; item: string }>(rows: T[], hidden: readonly HiddenPrinten[]) {
  return rows.filter((row) => !printenIsHidden(row.party, row.item, hidden))
}

export async function readHiddenPrinten() {
  const store = await readStore()
  return store?.hidden ?? []
}

export async function hidePrintenProduct(party: string, item: string) {
  const name = cleanName(item)
  if (!(LEDGER_PARTIES as readonly string[]).includes(party) || !name) return false
  const hidden = await readHiddenPrinten()
  if (printenIsHidden(party, name, hidden)) return true
  return writeHidden([...hidden, { party, item: name }])
}

export async function revealPrintenProduct(party: string, item: string) {
  const hidden = await readHiddenPrinten()
  return writeHidden(hidden.filter((row) => row.party !== party || !samePrintenItem(row.item, item)))
}

function cleanName(value: string) {
  const name = value.trim().replace(/\s+/g, " ")
  if (!name || name.length > 160 || /[\u0000-\u001f]/.test(name)) return ""
  return name
}

async function readStore(): Promise<Store | null> {
  const [local, remote] = await Promise.all([readLocal(), readRemote()])
  if (!local) return remote
  if (!remote) return local
  return remote.updatedAt > local.updatedAt ? remote : local
}

async function readLocal(): Promise<Store | null> {
  try {
    return parseStore(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return null
  }
}

async function readRemote(): Promise<Store | null> {
  try {
    const text = await readStoredText(OBJECT)
    return text ? parseStore(JSON.parse(text)) : null
  } catch {
    return null
  }
}

async function writeHidden(hidden: HiddenPrinten[]) {
  const store = { updatedAt: new Date().toISOString(), hidden }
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

function parseStore(value: unknown): Store | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as { updatedAt?: unknown; hidden?: unknown }
  if (typeof record.updatedAt !== "string" || !Array.isArray(record.hidden)) return null
  const hidden = record.hidden.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as Partial<HiddenPrinten>
    if (typeof row.party !== "string" || typeof row.item !== "string") return []
    if (!(LEDGER_PARTIES as readonly string[]).includes(row.party)) return []
    const name = cleanName(row.item)
    if (!name) return []
    return [{ party: row.party, item: name }]
  })
  return { updatedAt: record.updatedAt, hidden }
}
