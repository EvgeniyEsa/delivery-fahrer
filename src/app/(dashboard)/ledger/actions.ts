"use server"

import { revalidatePath } from "next/cache"

import { hasOfficeSession } from "@/lib/office-session"
import { addLedgerEntry, removeLedgerEntry } from "@/lib/printen-ledger"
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

export async function deleteLedgerEntry(formData: FormData) {
  if (!(await canEditLedger())) return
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
