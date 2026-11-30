"use server"

import { revalidatePath } from "next/cache"

import { todayInBerlin } from "@/lib/delivery-date"
import { hasOfficeSession } from "@/lib/office-session"
import { addLedgerEntry, ledgerStock, listLedgerEntries, removeLedgerEntry } from "@/lib/printen-ledger"
import { EXPENSE_PARTIES, LEDGER_PARTIES, type LedgerKind } from "@/lib/printen-ledger-types"
import { hasPrintenSession } from "@/lib/printen-session"

export type LedgerFormState = { ok: true } | { ok: false; error: string } | null

export async function saveLedgerEntry(_previous: LedgerFormState, formData: FormData): Promise<LedgerFormState> {
  if (!(await canEditLedger())) return { ok: false, error: "Нет доступа." }
  const kind = String(formData.get("kind") ?? "")
  if (kind !== "purchase" && kind !== "sale" && kind !== "expense") {
    return { ok: false, error: "Выберите, что записываем." }
  }
  const date = String(formData.get("date") ?? "")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Укажите дату." }
  const party = String(formData.get("party") ?? "").trim()
  const allowed: readonly string[] = kind === "expense" ? EXPENSE_PARTIES : LEDGER_PARTIES
  if (!allowed.includes(party)) return { ok: false, error: "Выберите, откуда запись." }
  const item = String(formData.get("item") ?? "").trim()
  if (!item || item.length > 120) return { ok: false, error: "Напишите товар." }
  const quantity = readQuantity(String(formData.get("quantity") ?? ""))
  if (quantity === "bad") return { ok: false, error: "Количество — целое число." }
  if (kind !== "expense" && (!quantity || quantity < 1)) return { ok: false, error: "Для закупки и продажи нужно количество." }
  const amount = readMoney(String(formData.get("amount") ?? ""))
  if (amount == null) return { ok: false, error: "Укажите сумму." }
  const saved = await addLedgerEntry({ kind: kind as LedgerKind, date, party, item, quantity, amount })
  if (!saved.ok) return saved
  revalidatePath("/ledger")
  revalidatePath("/printen")
  return { ok: true }
}

export async function setLedgerRemainder(formData: FormData) {
  if (!(await canEditLedger())) return
  const party = String(formData.get("party") ?? "").trim()
  const item = String(formData.get("item") ?? "").trim()
  const left = readQuantity(String(formData.get("left") ?? ""))
  if (!(LEDGER_PARTIES as readonly string[]).includes(party) || !item || typeof left !== "number") return
  const rows = ledgerStock(await listLedgerEntries())
  const row = rows.find((entry) => entry.party === party && entry.item === item)
  if (!row) return
  const delta = row.left - left
  if (delta === 0) return
  const saved = await addLedgerEntry({
    kind: delta > 0 ? "sale" : "purchase",
    date: todayInBerlin(),
    party,
    item,
    quantity: Math.abs(delta),
    amount: 0,
  })
  if (!saved.ok) return
  revalidatePath("/ledger")
  revalidatePath("/printen")
}

export async function deleteLedgerEntry(formData: FormData) {
  if (!(await hasOfficeSession())) return
  const id = String(formData.get("id") ?? "").trim()
  if (!id) return
  await removeLedgerEntry(id)
  revalidatePath("/ledger")
  revalidatePath("/printen")
}

async function canEditLedger() {
  return (await hasOfficeSession()) || (await hasPrintenSession())
}

function readQuantity(raw: string) {
  const value = raw.trim()
  if (!value) return null
  if (!/^\d{1,4}$/.test(value)) return "bad" as const
  return Number(value)
}

function readMoney(raw: string) {
  const value = raw.trim().replace("€", "").replace(/\s/g, "").replace(",", ".")
  if (!value) return null
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0 || number > 100000) return null
  return Math.round(number * 100) / 100
}
