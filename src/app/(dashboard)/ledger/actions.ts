"use server"

import { revalidatePath } from "next/cache"

import { todayInBerlin } from "@/lib/delivery-date"
import { hasOfficeSession } from "@/lib/office-session"
import { addLedgerEntry, ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import { LEDGER_PARTIES } from "@/lib/printen-ledger-types"
import { hasPrintenSession } from "@/lib/printen-session"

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

async function canEditLedger() {
  return (await hasOfficeSession()) || (await hasPrintenSession())
}

function readQuantity(raw: string) {
  const value = raw.trim()
  if (!value) return null
  if (!/^\d{1,4}$/.test(value)) return "bad" as const
  return Number(value)
}
