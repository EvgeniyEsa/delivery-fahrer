"use server"

import { revalidatePath } from "next/cache"

import { todayInBerlin } from "@/lib/delivery-date"
import { hasOfficeSession } from "@/lib/office-session"
import { isPrintenItem, knownPurchaseNames, looseKey, parseExpenseDocument, parsePurchaseDocument, purchaseLineHolds, type ExpenseDraft, type InvoiceLine, type InvoiceParty } from "@/lib/printen-invoice"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import { savePrintenDocument } from "@/lib/printen-documents"
import { addLedgerEntry, addLedgerPurchases, attachLedgerDocument, listLedgerEntries } from "@/lib/printen-ledger"
import { EXPENSE_PARTIES, LEDGER_PARTIES } from "@/lib/printen-ledger-types"

const MAX_BYTES = 8 * 1024 * 1024

export type InvoiceReadState =
  | { ok: true; document: "purchase"; party: InvoiceParty | null; lines: InvoiceLine[] }
  | { ok: true; document: "expense"; expense: ExpenseDraft }
  | { ok: false; error: string }
  | null

export type InvoiceSaveState = { ok: true; added: number; skipped: number } | { ok: false; error: string } | null

export async function readPrintenInvoice(_previous: InvoiceReadState, formData: FormData): Promise<InvoiceReadState> {
  if (!(await hasOfficeSession())) return { ok: false, error: "Нет доступа." }
  const file = formData.get("invoice")
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Выберите PDF накладной." }
  if (file.size > MAX_BYTES) return { ok: false, error: "Файл больше 8 МБ." }
  if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    return { ok: false, error: "Нужен файл PDF." }
  }
  let rows: string[]
  try {
    rows = await invoiceRowsFromPdf(new Uint8Array(await file.arrayBuffer()))
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "not-pdf") return { ok: false, error: "Это не PDF." }
    if (code === "too-many-pages") return { ok: false, error: "В накладной больше 8 страниц." }
    return { ok: false, error: "Не удалось прочитать PDF." }
  }
  if (rows.length === 0) {
    return { ok: false, error: "В PDF нет текста. Нужна накладная, из которой можно скопировать текст, а не снимок." }
  }
  const expense = parseExpenseDocument(rows)
  if (expense.ok) return { ok: true, document: "expense", expense: expense.expense }
  const year = Number(todayInBerlin().slice(0, 4))
  const known = knownPurchaseNames(await listLedgerEntries(), null)
  const purchase = parsePurchaseDocument(rows, known, year)
  if (!purchase.ok) return purchase
  return { ok: true, document: "purchase", party: purchase.party, lines: purchase.lines }
}

export async function savePrintenInvoice(_previous: InvoiceSaveState, formData: FormData): Promise<InvoiceSaveState> {
  if (!(await hasOfficeSession())) return { ok: false, error: "Нет доступа." }
  const party = String(formData.get("party") ?? "")
  if (!(LEDGER_PARTIES as readonly string[]).includes(party)) return { ok: false, error: "Выберите пекарню." }
  const fallback = String(formData.get("fallbackDate") ?? "")
  const dates = formData.getAll("lineDate").map(String)
  const items = formData.getAll("item").map(String)
  const quantities = formData.getAll("quantity").map(String)
  const units = formData.getAll("unit").map(String)
  const amounts = formData.getAll("amount").map(String)
  if (items.length === 0 || items.length > 80) return { ok: false, error: "Нет позиций для записи." }
  if (new Set([dates.length, items.length, quantities.length, units.length, amounts.length]).size !== 1) {
    return { ok: false, error: "Накладная читается заново. Загрузите PDF ещё раз." }
  }
  const known = knownPurchaseNames(await listLedgerEntries(), party as InvoiceParty)
  const purchases: Array<{ date: string; party: string; item: string; quantity: number; amount: number }> = []
  for (let index = 0; index < items.length; index += 1) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dates[index]) ? dates[index] : fallback
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Укажите дату накладной." }
    const item = items[index].trim()
    if (!item || item.length > 120) return { ok: false, error: "В строке нет названия товара." }
    if (!isPrintenItem(item)) return { ok: false, error: "В Printen записываются только позиции Printen." }
    const quantity = Number(quantities[index])
    const unit = Number(units[index])
    const amount = Number(amounts[index])
    if (!purchaseLineHolds(quantity, unit, amount)) return { ok: false, error: "Строка накладной не сходится." }
    const key = looseKey(item)
    const hits = known.filter((name) => looseKey(name) === key)
    const named = hits.includes(item) ? item : (hits.sort((left, right) => right.length - left.length)[0] ?? item)
    purchases.push({ date, party, item: named, quantity, amount: Math.round(amount * 100) / 100 })
  }
  const saved = await addLedgerPurchases(purchases)
  if (!saved.ok) return saved
  revalidatePath("/ledger")
  revalidatePath("/printen")
  return saved
}

export async function savePrintenExpense(_previous: InvoiceSaveState, formData: FormData): Promise<InvoiceSaveState> {
  if (!(await hasOfficeSession())) return { ok: false, error: "Нет доступа." }
  const date = String(formData.get("date") ?? "")
  const party = String(formData.get("party") ?? "")
  const item = String(formData.get("item") ?? "").trim()
  const amount = Math.round(Number(formData.get("amount")) * 100) / 100
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "В счёте нет даты оплаты." }
  if (!(EXPENSE_PARTIES as readonly string[]).includes(party)) return { ok: false, error: "Не понял рубрику расхода." }
  if (!item || item.length > 120) return { ok: false, error: "В счёте нет названия." }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return { ok: false, error: "В счёте нет итоговой суммы." }
  const uploaded = formData.get("invoice")
  const bytes = uploaded instanceof File && uploaded.size > 0 ? new Uint8Array(await uploaded.arrayBuffer()) : null
  if (bytes && (bytes.byteLength > MAX_BYTES || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-")) {
    return { ok: false, error: "Нужен файл PDF не больше 8 МБ." }
  }
  const current = await listLedgerEntries()
  const samePayment = current.find(
    (entry) => entry.kind === "expense" && entry.party === party && entry.sort === date && entry.amount === amount,
  )
  if (samePayment) {
    if (bytes && !samePayment.documentId) {
      const stored = await savePrintenDocument(samePayment.id, bytes)
      if (!stored || !(await attachLedgerDocument(samePayment.id))) {
        return { ok: false, error: "Не удалось сохранить файл счёта." }
      }
    }
    revalidatePath("/ledger")
    revalidatePath("/printen")
    return { ok: true, added: 0, skipped: 1 }
  }
  const id = crypto.randomUUID()
  if (bytes && !(await savePrintenDocument(id, bytes))) return { ok: false, error: "Не удалось сохранить файл счёта." }
  const saved = await addLedgerEntry({ id, kind: "expense", date, party, item, quantity: null, amount, documentId: bytes ? id : null })
  if (!saved.ok) return saved
  revalidatePath("/ledger")
  revalidatePath("/printen")
  return { ok: true, added: 1, skipped: 0 }
}
