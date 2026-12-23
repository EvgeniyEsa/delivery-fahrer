import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { renamePrintenOrderItem } from "@/lib/printen-day-orders"
import { ledgerStock, listLedgerEntries, renameLedgerItems } from "@/lib/printen-ledger"
import { LEDGER_PARTIES } from "@/lib/printen-ledger-types"
import {
  applyPrintenNames,
  printenDisplayName,
  rememberPrintenName,
  type PrintenName,
} from "@/lib/printen-name-map"
import { renamePrintenPhoto } from "@/lib/printen-photos"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export type { PrintenName }
export { applyPrintenNames, printenDisplayName }

const FILE = localDataPath("printen-names.json")
const OBJECT = "printen-names.json"

type Store = {
  updatedAt: string
  names: PrintenName[]
}

export async function readPrintenNames() {
  const store = await readStore()
  return store?.names ?? []
}

export async function renamePrintenProduct(party: string, from: string, to: string) {
  const source = cleanName(from)
  const target = cleanName(to)
  if (!(LEDGER_PARTIES as readonly string[]).includes(party) || !source || !target) {
    return { ok: false as const, error: "Введите название." }
  }
  if (source === target) return { ok: true as const }
  const names = await readPrintenNames()
  const stock = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
  const hasSource = stock.some((row) => row.party === party && row.item === source)
  const hasTarget = stock.some((row) => row.party === party && row.item === target)
  if (!hasSource && !hasTarget) return { ok: false as const, error: "Этой позиции уже нет." }
  if (hasSource && hasTarget) return { ok: false as const, error: "Такое название уже есть." }
  if (hasSource) {
    const renamedEntries = await renameLedgerItems(party, source, target, names)
    if (!renamedEntries) return { ok: false as const, error: "Не удалось сохранить название." }
  }
  const photo = await renamePrintenPhoto(party, source, target)
  const order = await renamePrintenOrderItem(party, source, target)
  const saved = await writeNames(rememberPrintenName(names, party, source, target))
  if (!photo || !order || !saved) return { ok: false as const, error: "Не удалось сохранить название." }
  return { ok: true as const }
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

async function writeNames(names: PrintenName[]) {
  const store = { updatedAt: new Date().toISOString(), names }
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
  const record = value as { updatedAt?: unknown; names?: unknown }
  if (typeof record.updatedAt !== "string" || !Array.isArray(record.names)) return null
  const names = record.names.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as Partial<PrintenName>
    if (typeof row.party !== "string" || typeof row.from !== "string" || typeof row.to !== "string") return []
    if (!(LEDGER_PARTIES as readonly string[]).includes(row.party)) return []
    const from = cleanName(row.from)
    const to = cleanName(row.to)
    if (!from || !to || from === to) return []
    return [{ party: row.party, from, to }]
  })
  return { updatedAt: record.updatedAt, names }
}
