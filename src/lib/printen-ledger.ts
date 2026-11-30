import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredText, writeDataText } from "@/lib/stored-json"
import type { LedgerEntry, LedgerKind, StockRow } from "@/lib/printen-ledger-types"

export type { LedgerEntry, LedgerKind, StockRow }

const FILE = path.join(process.cwd(), "data", "printen-ledger.json")
const OBJECT = "printen-ledger.json"

type Store = {
  updatedAt: string
  entries: LedgerEntry[]
}

const SEED: LedgerEntry[] = []

export function ledgerTotals(entries: LedgerEntry[]) {
  const sum = (kind: LedgerKind) =>
    roundMoney(entries.filter((item) => item.kind === kind).reduce((total, item) => total + item.amount, 0))
  const purchases = sum("purchase")
  const expenses = sum("expense")
  const sales = sum("sale")
  return { purchases, expenses, sales, spent: roundMoney(purchases + expenses) }
}

const STOCK_NAMES: Record<string, string> = {}

export function ledgerItemName(party: string, item: string) {
  const mapped = STOCK_NAMES[`${party}\u0000${stockName(item)}`]
  if (mapped) return mapped
  if (party === "Heidbüchel" && /mitgenommen/i.test(item) && /wei[sß]/i.test(item)) return "Nußprinten weiß"
  if (party === "Heidbüchel" && /printenholzkiste/i.test(item) && /\b2er\b/i.test(item)) return "Holzkiste 2er"
  return item
}

export function ledgerStock(entries: LedgerEntry[]): StockRow[] {
  const rows = new Map<string, StockRow>()
  for (const item of entries) {
    if (item.kind === "expense" || item.quantity == null) continue
    const name = ledgerItemName(item.party, item.item)
    const key = `${item.party}\u0000${stockName(name)}`
    const row = rows.get(key) ?? {
      key,
      party: item.party,
      item: name,
      bought: 0,
      sold: 0,
      left: 0,
      boughtAmount: 0,
    }
    if (item.kind === "purchase") {
      row.bought += item.quantity
      row.boughtAmount = roundMoney(row.boughtAmount + item.amount)
      if (name.length > row.item.length) row.item = name
    } else {
      row.sold += item.quantity
    }
    row.left = row.bought - row.sold
    rows.set(key, row)
  }
  return [...rows.values()].sort(
    (left, right) => left.party.localeCompare(right.party, "ru") || left.item.localeCompare(right.item, "de"),
  )
}

export async function applyLedgerNames() {
  const store = await readStore()
  if (!store) return { changed: 0 }
  let changed = 0
  const entries = store.entries.map((entry) => {
    const item = ledgerItemName(entry.party, entry.item)
    if (item === entry.item) return entry
    changed += 1
    return { ...entry, item }
  })
  if (changed === 0) return { changed: 0 }
  const saved = await writeStore({ updatedAt: store.updatedAt, entries })
  return saved ? { changed } : { changed: 0 }
}

export async function listLedgerEntries() {
  const store = await readStore()
  return store?.entries ?? SEED
}

export async function addLedgerEntry(input: {
  kind: LedgerKind
  date: string
  party: string
  item: string
  quantity: number | null
  amount: number
}) {
  const current = await listLedgerEntries()
  const unitPrice =
    input.quantity && input.quantity > 0 ? roundMoney(input.amount / input.quantity) : null
  const next: LedgerEntry = {
    id: crypto.randomUUID(),
    kind: input.kind,
    sort: input.date,
    label: formatLedgerDay(input.date),
    party: input.party,
    item: input.item,
    quantity: input.quantity,
    unitPrice,
    amount: input.amount,
  }
  const saved = await writeStore({ updatedAt: "", entries: [next, ...current] })
  return saved ? { ok: true as const } : { ok: false as const, error: "Не удалось сохранить запись." }
}

export async function addLedgerPurchases(
  inputs: Array<{ date: string; party: string; item: string; quantity: number; amount: number }>,
) {
  const current = await listLedgerEntries()
  const fresh: LedgerEntry[] = []
  let skipped = 0
  for (const input of inputs) {
    const duplicate = current.some(
      (item) =>
        item.kind === "purchase" &&
        item.party === input.party &&
        item.sort === input.date &&
        stockName(item.item) === stockName(input.item) &&
        item.quantity === input.quantity &&
        item.amount === input.amount,
    )
    if (duplicate) {
      skipped += 1
      continue
    }
    fresh.push({
      id: crypto.randomUUID(),
      kind: "purchase",
      sort: input.date,
      label: formatLedgerDay(input.date),
      party: input.party,
      item: input.item,
      quantity: input.quantity,
      unitPrice: roundMoney(input.amount / input.quantity),
      amount: input.amount,
    })
  }
  if (fresh.length === 0) return { ok: true as const, added: 0, skipped }
  const saved = await writeStore({ updatedAt: "", entries: [...fresh, ...current] })
  return saved
    ? { ok: true as const, added: fresh.length, skipped }
    : { ok: false as const, error: "Не удалось сохранить накладную." }
}

export async function removeLedgerEntry(id: string) {
  const current = await listLedgerEntries()
  if (!current.some((item) => item.id === id)) return { ok: false as const, error: "Запись уже удалена." }
  const saved = await writeStore({ updatedAt: "", entries: current.filter((item) => item.id !== id) })
  return saved ? { ok: true as const } : { ok: false as const, error: "Не удалось удалить запись." }
}

function stockName(item: string) {
  return item.trim().toLocaleLowerCase("de").replace(/-/g, "").replace(/\s+/g, "")
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

function formatLedgerDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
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

export async function clearLedger() {
  return writeStore({ updatedAt: "", entries: [] })
}

async function writeStore(store: Store) {
  store.updatedAt = new Date().toISOString()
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
  const record = value as { updatedAt?: unknown; entries?: unknown }
  if (!Array.isArray(record.entries)) return null
  const entries = record.entries.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as Partial<LedgerEntry>
    if (row.kind !== "purchase" && row.kind !== "sale" && row.kind !== "expense") return []
    if (typeof row.id !== "string" || typeof row.item !== "string" || typeof row.party !== "string") return []
    if (typeof row.sort !== "string" || typeof row.label !== "string") return []
    if (typeof row.amount !== "number" || !Number.isFinite(row.amount)) return []
    const quantity = typeof row.quantity === "number" && Number.isFinite(row.quantity) ? row.quantity : null
    const unitPrice = typeof row.unitPrice === "number" && Number.isFinite(row.unitPrice) ? row.unitPrice : null
    return [{ ...row, quantity, unitPrice, amount: row.amount } as LedgerEntry]
  })
  return {
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
    entries,
  }
}
