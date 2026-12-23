import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { printenDisplayName, type PrintenName } from "@/lib/printen-name-map"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import type { LedgerEntry, LedgerKind, StockRow } from "@/lib/printen-ledger-types"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export type { LedgerEntry, LedgerKind, StockRow }

const FILE = localDataPath("printen-ledger.json")
const OBJECT = "printen-ledger.json"

type Store = {
  updatedAt: string
  entries: LedgerEntry[]
}

function entry(
  id: string,
  kind: LedgerKind,
  sort: string,
  label: string,
  party: string,
  item: string,
  quantity: number | null,
  unitPrice: number | null,
  amount: number,
): LedgerEntry {
  return { id, kind, sort, label, party, item, quantity, unitPrice, amount }
}

function buy(
  id: string,
  sort: string,
  label: string,
  party: string,
  item: string,
  quantity: number,
  unitPrice: number,
  amount: number,
) {
  return entry(id, "purchase", sort, label, party, item, quantity, unitPrice, amount)
}

function cost(
  id: string,
  sort: string,
  label: string,
  party: string,
  item: string,
  amount: number,
  quantity: number | null = null,
) {
  return entry(id, "expense", sort, label, party, item, quantity, null, amount)
}

// Amounts are the Betrag column from the sheets. Some Heidbüchel rows do not equal Stück × B.Preis.
const SEED: LedgerEntry[] = [
  buy("h01", "2026-10-15", "1.10.–15.10", "Heidbüchel", "Kräuterprinten", 4, 4, 12),
  buy("h02", "2026-10-15", "1.10.–15.10", "Heidbüchel", "Prinzessprinten", 3, 4.2, 8.19),
  buy("h03", "2026-10-25", "16.10.–25.10", "Heidbüchel", "Kräuterprinten", 9, 4, 27),
  buy("h04", "2026-10-25", "16.10.–25.10", "Heidbüchel", "Prinzessprinten", 7, 4.2, 22.05),
  buy("h05", "2026-10-25", "16.10.–25.10", "Heidbüchel", "Schokoprinten weiß", 1, 5.4, 4.05),
  buy("h06", "2026-10-25", "16.10.–25.10", "Heidbüchel", "Nußprinten dkl.", 4, 6.8, 20.4),
  buy("h07", "2026-10-25", "16.10.–25.10", "Heidbüchel", "Dinkelprinten mit Cranberries", 5, 4.65, 17.44),
  buy("h08", "2026-10-25", "16.10.–25.10", "Heidbüchel", "Mandel-Nougat", 1, 7.8, 5.85),
  buy("h09", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Holzkiste 2er", 1, 5, 5),
  buy("h10", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Kräuterprinten", 16, 4, 48),
  buy("h11", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Printenmischung", 4, 7, 21),
  buy("h12", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Prinzessprinten", 8, 4.2, 25.2),
  buy("h13", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Nußprinten dkl.", 1, 6.8, 5.1),
  buy("h14", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Schokoprinten voll.", 1, 5.4, 4.05),
  buy("h15", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Delikatessprintenmischung", 2, 7.85, 11.78),
  buy("h16", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Dinkelprinten mit Cranberries", 4, 4.65, 13.95),
  buy("h17", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Mandel-Nougat", 2, 7.8, 11.7),
  buy("h18", "2026-10-30", "26.10.–30.10", "Heidbüchel", "Holzkiste 2er", 3, 5, 15),
  buy("h19", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Kräuterprinten", 17, 4, 51),
  buy("h20", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Prinzessprinten", 9, 4.2, 28.35),
  buy("h21", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Nußprinten weiß", 1, 6.8, 5.1),
  buy("h22", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Nußprinten weiß", 2, 6.8, 10.2),
  buy("h23", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Delikatessprintenmischung", 2, 7.85, 11.78),
  buy("h24", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Dinkelprinten mit Cranberries", 6, 4.65, 20.93),
  buy("h25", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Weichprinten gemischt", 3, 6.8, 15.3),
  buy("h26", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Holzkiste 2er", 3, 5, 15),
  buy("h27", "2026-11-03", "30.10.–3.11", "Heidbüchel", "Holzkiste 3er", 2, 5.6, 11.2),
  buy("h28", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Kräuterprinten", 19, 4, 57),
  buy("h29", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Prinzessprinten", 19, 4.2, 59.85),
  buy("h30", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Nußprinten dkl.", 2, 6.8, 10.2),
  buy("h31", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Nußprinten weiß", 3, 6.8, 15.3),
  buy("h32", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Delikatessprintenmischung", 14, 7.85, 82.43),
  buy("h33", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Dinkelprinten mit Cranberries", 3, 4.65, 10.46),
  buy("h34", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Weichprinten gemischt", 7, 6.8, 35.7),
  buy("h35", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Holzkiste 2er", 5, 5, 25),
  buy("h36", "2026-11-09", "4.11.–9.11", "Heidbüchel", "Holzkiste 3er", 7, 5.6, 39.2),
  buy("m01", "2026-10-20", "11.10.–20.10", "Moss", "Kräuter-Printe", 15, 4, 60),
  buy("m02", "2026-11-10", "1.11.–10.11", "Moss", "Kräuter Printe", 12, 4.1, 49.2),
  buy("m03", "2026-11-10", "1.11.–10.11", "Moss", "Kräuter-Mandel-Moppen", 1, 5.2, 5.2),
  buy("k01", "2026-08-15", "15.08.2026", "Kockartz", "Kräuterprinten 200 g", 1, 2.39, 2.39),
  buy("k02", "2026-09-15", "15.09.2026", "Kockartz", "Printen Choco 200 g", 2, 3.59, 7.18),
  buy("k03", "2026-09-15", "15.09.2026", "Kockartz", "Printen Choco Nuss 200 g", 2, 4.29, 8.58),
  buy("k04", "2026-09-15", "15.09.2026", "Kockartz", "Spekulatius 200 g", 1, 3.13, 3.13),
  buy("k05", "2026-09-15", "15.09.2026", "Kockartz", "Spekulatius Choco 200 g", 2, 3.77, 7.54),
  buy("k06", "2026-09-30", "30.09.2026", "Kockartz", "Kräuterprinten 200 g", 3, 2.45, 7.35),
  buy("k07", "2026-09-30", "30.09.2026", "Kockartz", "Printen Choco Nuss 200 g", 1, 4.29, 4.29),
  buy("k08", "2026-09-30", "30.09.2026", "Kockartz", "Saftprinten Choco 200 g", 1, 3.86, 3.86),
  buy("k09", "2026-09-30", "30.09.2026", "Kockartz", "Saftprinten Choco Milch 200 g", 1, 3.89, 3.89),
  buy("k10", "2026-09-30", "30.09.2026", "Kockartz", "Saftprinten Mandelmilch 200 g", 1, 4.6, 4.6),
  buy("k11", "2026-09-30", "30.09.2026", "Kockartz", "Printen Konfekt 200 g", 1, 4.97, 4.97),
  buy("k12", "2026-09-30", "30.09.2026", "Kockartz", "Saftprinten Orange 200 g", 1, 4.57, 4.57),
  buy("k13", "2026-09-30", "30.09.2026", "Kockartz", "Saftprinten Weiss 200 g", 1, 3.95, 3.95),
  buy("k14", "2026-09-30", "30.09.2026", "Kockartz", "Spekulatius 200 g", 1, 3.13, 3.13),
  buy("k15", "2026-09-30", "30.09.2026", "Kockartz", "Spekulatius Mandel 200 g", 1, 3.59, 3.59),
  buy("k16", "2026-10-15", "15.10.2026", "Kockartz", "Kräuterprinten 200 g", 21, 2.45, 51.45),
  buy("k17", "2026-10-15", "15.10.2026", "Kockartz", "Printen Choco 200 g", 8, 3.59, 28.72),
  buy("k18", "2026-10-15", "15.10.2026", "Kockartz", "Printen Choco Nuss 200 g", 1, 4.29, 4.29),
  buy("k19", "2026-10-15", "15.10.2026", "Kockartz", "Saftprinten Choco 200 g", 7, 3.86, 27.02),
  buy("k20", "2026-10-15", "15.10.2026", "Kockartz", "Saftprinten Mandelmilch 200 g", 2, 4.6, 9.2),
  buy("k21", "2026-10-15", "15.10.2026", "Kockartz", "Spekulatius 200 g", 1, 3.13, 3.13),
  buy("k22", "2026-10-15", "15.10.2026", "Kockartz", "Spekulatius Mandel 200 g", 5, 3.59, 17.95),
  buy("k23", "2026-10-15", "15.10.2026", "Kockartz", "Spekulatius Choco 200 g", 1, 3.77, 3.77),
  buy("k24", "2026-10-31", "31.10.2026", "Kockartz", "Kräuterprinten 200 g", 3, 2.45, 7.35),
  buy("k25", "2026-10-31", "31.10.2026", "Kockartz", "Saftprinten Choco 200 g", 1, 3.86, 3.86),
  buy("k26", "2026-10-31", "31.10.2026", "Kockartz", "Saftprinten Weiss 200 g", 2, 3.95, 7.9),
  buy("k27", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Kräuterprinten 200 g", 24, 2.45, 58.8),
  buy("k28", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Printen Choco 200 g", 5, 3.59, 17.95),
  buy("k29", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Printen Choco Nuss 200 g", 9, 4.29, 38.61),
  buy("k30", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Saftprinten Choco 200 g", 2, 3.86, 7.72),
  buy("k31", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Saftprinten Mandelmilch 200 g", 3, 4.6, 13.8),
  buy("k32", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Spekulatius 200 g", 4, 3.13, 12.52),
  buy("k33", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Spekulatius Mandel 200 g", 11, 3.59, 39.49),
  buy("k34", "2026-10-31", "31.10.2026, вторая", "Kockartz", "Spekulatius Choco 200 g", 1, 3.77, 3.77),
  cost("e01", "2026-10-21", "21.10.2026", "Verpackung", "Folding Box 342×240×74, 200 шт.", 226.6, 200),
  cost("e02", "2026-10-21", "21.10.2026", "Verpackung", "Folding Box 215×155×74, 100 шт.", 85.68, 100),
  cost("e03", "2026-10-21", "21.10.2026", "Verpackung", "Маты из гофрокартона, 150 шт.", 39.54, 150),
  cost("e04", "2026-10-27", "27.10.2026", "Verpackung", "Amazon Basics Klebeband, 12 рулонов", 17.09, 1),
  cost("e05", "2026-10-27", "27.10.2026", "Verpackung", "tesapack Abroller-Set", 12.99, 1),
  cost("e06", "2026-07-31", "31.07.2026", "Комиссия Amazon", "Gebühren für Verkaufen", 46.41),
  cost("e07", "2026-08-31", "31.08.2026", "Комиссия Amazon", "Gebühren für Verkaufen", 46.41),
  cost("e08", "2026-09-30", "30.09.2026", "Комиссия Amazon", "Gebühren für Verkaufen", 4.9),
  cost("e09", "2026-09-30", "30.09.2026", "Комиссия Amazon", "Gebühren für Verkaufen", 46.41),
  cost("e10", "2026-10-31", "31.10.2026", "Комиссия Amazon", "Gebühren für Verkaufen", 405.81),
  cost("e11", "2026-09-30", "26.08–30.09", "Реклама Amazon", "Amz Reklame", 1.27),
  cost("e12", "2026-10-02", "30.09–02.10", "Реклама Amazon", "Amz Reklame", 5.94),
  cost("e13", "2026-10-05", "02.10–05.10", "Реклама Amazon", "Amz Reklame", 12.17),
  cost("e14", "2026-10-08", "05.10–08.10", "Реклама Amazon", "Amz Reklame", 30.04),
  cost("e15", "2026-10-11", "08.10–11.10", "Реклама Amazon", "Amz Reklame", 60.67),
  cost("e16", "2026-10-20", "11.10–20.10", "Реклама Amazon", "Amz Reklame", 179.02),
  cost("e17", "2026-10-29", "20.10–29.10", "Реклама Amazon", "Amz Reklame", 241.97),
  cost("e18", "2026-11-02", "29.10–02.11", "Реклама Amazon", "Amz Reklame", 136.58),
  cost("e19", "2026-11-27", "27.11.2026", "Лицензия", "Lizenzero на 2027", 46.41),
]

export function ledgerTotals(entries: LedgerEntry[]) {
  const sum = (kind: LedgerKind) =>
    roundMoney(entries.filter((item) => item.kind === kind).reduce((total, item) => total + item.amount, 0))
  const purchases = sum("purchase")
  const expenses = sum("expense")
  const sales = sum("sale")
  return { purchases, expenses, sales, spent: roundMoney(purchases + expenses) }
}

const STOCK_NAMES: Record<string, string> = {
  "Heidbüchel\u0000dinkelprinten": "Dinkelprinten mit Cranberries",
}

const ALWAYS_IN_STOCK = [
  ["Heidbüchel", "Honigprinten Weißschokolade"],
  ["Heidbüchel", "Honigprinten Milchschokolade"],
  ["Heidbüchel", "Honigprinten Dunkelschokolade"],
  ["Heidbüchel", "Honigprinten Mischung"],
  ["Heidbüchel", "Holzkiste 4er"],
  ["Heidbüchel", "Dinkelprinte mit Cranberries und weißer Schokolade"],
  ["Kockartz", "Holzkiste 2er"],
  ["Moss", "Holzkiste Einer"],
  ["Moss", "Holzkiste Zweier"],
] as const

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
    } else if (item.kind === "count") {
      if (item.quantity >= 0) row.bought += item.quantity
      else row.sold += -item.quantity
    } else {
      row.sold += item.quantity
    }
    row.left = row.bought - row.sold
    rows.set(key, row)
  }
  for (const [party, item] of ALWAYS_IN_STOCK) {
    const key = `${party}\u0000${stockName(item)}`
    if (rows.has(key)) continue
    rows.set(key, { key, party, item, bought: 0, sold: 0, left: 0, boughtAmount: 0 })
  }
  return [...rows.values()].sort(
    (left, right) => left.party.localeCompare(right.party, "ru") || printenItemSort(left.item, right.item),
  )
}

export function printenItemSort(left: string, right: string) {
  const crate = (name: string) => (/\bholzkiste\b/i.test(name) ? 1 : 0)
  return crate(left) - crate(right) || left.localeCompare(right, "de")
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

export async function renameLedgerItems(party: string, from: string, to: string, names: readonly PrintenName[]) {
  const store = await readStore()
  if (!store) return true
  let changed = false
  const entries = store.entries.map((entry) => {
    if (entry.party !== party || entry.kind === "expense") return entry
    const shown = printenDisplayName(entry.party, entry.item, names)
    if (entry.item !== from && shown !== from) return entry
    changed = true
    return { ...entry, item: to }
  })
  if (!changed) return true
  return writeStore({ updatedAt: store.updatedAt, entries })
}

export async function addLedgerEntry(input: {
  id?: string
  kind: LedgerKind
  date: string
  party: string
  item: string
  quantity: number | null
  amount: number
  documentId?: string | null
}) {
  const current = await listLedgerEntries()
  const unitPrice =
    input.kind === "count" || !input.quantity || input.quantity <= 0
      ? null
      : roundMoney(input.amount / input.quantity)
  const next: LedgerEntry = {
    id: input.id ?? crypto.randomUUID(),
    kind: input.kind,
    sort: input.date,
    label: formatLedgerDay(input.date),
    party: input.party,
    item: input.item,
    quantity: input.quantity,
    unitPrice,
    amount: input.amount,
    documentId: input.documentId ?? null,
  }
  const saved = await writeStore({ updatedAt: "", entries: [next, ...current] })
  return saved ? { ok: true as const } : { ok: false as const, error: "Не удалось сохранить запись." }
}

export async function addLedgerPurchases(
  inputs: Array<{ date: string; party: string; item: string; quantity: number; amount: number; unit?: number }>,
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
      unitPrice: roundMoney(input.unit && input.unit > 0 ? input.unit : input.amount / input.quantity),
      amount: input.amount,
      documentId: null,
    })
  }
  if (fresh.length === 0) return { ok: true as const, added: 0, skipped }
  const saved = await writeStore({ updatedAt: "", entries: [...fresh, ...current] })
  return saved
    ? { ok: true as const, added: fresh.length, skipped }
    : { ok: false as const, error: "Не удалось сохранить накладную." }
}

export async function attachLedgerDocument(id: string) {
  const current = await listLedgerEntries()
  if (!current.some((item) => item.id === id)) return false
  return writeStore({
    updatedAt: "",
    entries: current.map((item) => (item.id === id ? { ...item, documentId: id } : item)),
  })
}

export async function reclassifyRemainderRows() {
  const store = await readStore()
  if (!store) return { changed: 0 }
  const before = stockSignature(ledgerStock(store.entries))
  let changed = 0
  const entries = store.entries.map((item) => {
    if (item.documentId || item.amount !== 0) return item
    if (item.kind !== "purchase" && item.kind !== "sale") return item
    if (item.quantity == null || item.quantity === 0) return item
    if (item.unitPrice != null && item.unitPrice !== 0) return item
    changed += 1
    const quantity = item.kind === "sale" ? -Math.abs(item.quantity) : Math.abs(item.quantity)
    return { ...item, kind: "count" as const, quantity, unitPrice: null, amount: 0 }
  })
  if (changed === 0) return { changed: 0 }
  if (stockSignature(ledgerStock(entries)) !== before) return { changed: 0 }
  const saved = await writeStore({ updatedAt: store.updatedAt, entries })
  return saved ? { changed } : { changed: 0 }
}

function stockSignature(rows: StockRow[]) {
  return rows
    .map((row) => `${row.party}\u0000${row.item}\u0000${row.left}`)
    .sort()
    .join("\n")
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

export function samePrintenItem(left: string, right: string) {
  return stockName(left) === stockName(right)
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
    if (row.kind !== "purchase" && row.kind !== "sale" && row.kind !== "expense" && row.kind !== "count") return []
    if (typeof row.id !== "string" || typeof row.item !== "string" || typeof row.party !== "string") return []
    if (typeof row.sort !== "string" || typeof row.label !== "string") return []
    if (typeof row.amount !== "number" || !Number.isFinite(row.amount)) return []
    const quantity = typeof row.quantity === "number" && Number.isFinite(row.quantity) ? row.quantity : null
    const unitPrice = typeof row.unitPrice === "number" && Number.isFinite(row.unitPrice) ? row.unitPrice : null
    const documentId = typeof row.documentId === "string" && /^[A-Za-z0-9-]{1,80}$/.test(row.documentId) ? row.documentId : null
    return [{ ...row, quantity, unitPrice, amount: row.amount, documentId } as LedgerEntry]
  })
  return {
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
    entries,
  }
}
