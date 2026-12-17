"use server"

import { revalidatePath } from "next/cache"

import { todayInBerlin } from "@/lib/delivery-date"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"
import { addLedgerEntry, ledgerStock, listLedgerEntries, samePrintenItem } from "@/lib/printen-ledger"
import { hidePrintenProduct, printenIsHidden, readHiddenPrinten, revealPrintenProduct } from "@/lib/printen-hidden"
import { applyPrintenNames, readPrintenNames, renamePrintenProduct } from "@/lib/printen-names"
import { LEDGER_PARTIES } from "@/lib/printen-ledger-types"

export async function setLedgerRemainder(formData: FormData) {
  if (!(await canEditLedger())) return
  const party = String(formData.get("party") ?? "").trim()
  const item = String(formData.get("item") ?? "").trim()
  const left = readQuantity(String(formData.get("left") ?? ""))
  if (!(LEDGER_PARTIES as readonly string[]).includes(party) || !item || typeof left !== "number") return
  const names = await readPrintenNames()
  const rows = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
  const row = rows.find((entry) => entry.party === party && entry.item === item)
  if (!row) return
  const delta = left - row.left
  if (delta === 0) return
  const saved = await addLedgerEntry({
    kind: "count",
    date: todayInBerlin(),
    party,
    item,
    quantity: delta,
    amount: 0,
  })
  if (!saved.ok) return
  revalidatePrinten()
}

export async function createPrintenProduct(party: string, name: string) {
  if (!(await canCreatePrintenProduct())) return { ok: false as const, error: "Нет доступа." }
  const item = name.trim().replace(/\s+/g, " ")
  if (!(LEDGER_PARTIES as readonly string[]).includes(party) || !item || item.length > 160 || /[\u0000-\u001f]/.test(item)) {
    return { ok: false as const, error: "Введите название." }
  }
  const names = await readPrintenNames()
  const hidden = await readHiddenPrinten()
  const stock = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
  const existing = stock.find((row) => row.party === party && samePrintenItem(row.item, item))
  if (existing && !printenIsHidden(party, existing.item, hidden)) {
    return { ok: false as const, error: "Такое название уже есть." }
  }
  if (printenIsHidden(party, item, hidden)) {
    const shown = await revealPrintenProduct(party, existing?.item ?? item)
    if (!shown) return { ok: false as const, error: "Не удалось сохранить запись." }
    if (existing) {
      revalidatePrinten()
      return { ok: true as const }
    }
  }
  const saved = await addLedgerEntry({
    kind: "count",
    date: todayInBerlin(),
    party,
    item,
    quantity: 0,
    amount: 0,
  })
  if (!saved.ok) return { ok: false as const, error: saved.error }
  revalidatePrinten()
  return { ok: true as const }
}

export async function deletePrintenProduct(party: string, item: string) {
  if (!(await hasOfficeSession())) return { ok: false as const, error: "Нет доступа." }
  const name = item.trim().replace(/\s+/g, " ")
  if (!(LEDGER_PARTIES as readonly string[]).includes(party) || !name || name.length > 160 || /[\u0000-\u001f]/.test(name)) {
    return { ok: false as const, error: "Этой позиции уже нет." }
  }
  const names = await readPrintenNames()
  const stock = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
  const row = stock.find((entry) => entry.party === party && samePrintenItem(entry.item, name))
  if (!row) return { ok: false as const, error: "Этой позиции уже нет." }
  const saved = await hidePrintenProduct(party, row.item)
  if (!saved) return { ok: false as const, error: "Не удалось сохранить запись." }
  revalidatePrinten()
  return { ok: true as const }
}

export async function renamePrintenStockName(party: string, from: string, to: string) {
  if (!(await canEditLedger())) return { ok: false as const, error: "Нет доступа." }
  const saved = await renamePrintenProduct(party, from, to)
  if (!saved.ok) return saved
  revalidatePrinten()
  return { ok: true as const }
}

function revalidatePrinten() {
  revalidatePath("/ledger")
  revalidatePath("/printen")
  revalidatePath("/driver")
  revalidatePath("/driver/printen")
}

async function canEditLedger() {
  return hasOfficeSession()
}

async function canCreatePrintenProduct() {
  return (await hasOfficeSession()) || (await hasPrintenSession())
}

function readQuantity(raw: string) {
  const value = raw.trim()
  if (!value) return null
  if (!/^\d{1,4}$/.test(value)) return "bad" as const
  return Number(value)
}
