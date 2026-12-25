"use server"

import { revalidatePath } from "next/cache"

import { todayInBerlin } from "@/lib/delivery-date"
import { hasOfficeSession } from "@/lib/office-session"
import { isPrintenItem, knownPurchaseNames, knownPurchasePrices, looseKey, parseBillExpense, parseDhlExpense, parseExpenseDocument, parsePurchaseDocument, purchaseLineHolds, type ExpenseDraft, type InvoiceLine, type InvoiceParty } from "@/lib/printen-invoice"
import { expenseUploadKind } from "@/lib/printen-expense-file"
import { invoiceRowsFromImage } from "@/lib/printen-invoice-image"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import { decodeAmazonCsv, isAmazonTransactionCsv, parseAmazonTransactionCsv } from "@/lib/amazon-transaction-csv"
import { savePrintenDocument } from "@/lib/printen-documents"
import { addLedgerEntry, addLedgerPurchases, attachLedgerDocument, listLedgerEntries } from "@/lib/printen-ledger"
import { printenDisplayName, readPrintenNames } from "@/lib/printen-names"
import { EXPENSE_PARTIES, LEDGER_PARTIES } from "@/lib/printen-ledger-types"

const MAX_BYTES = 8 * 1024 * 1024

export type InvoiceReadState =
  | { ok: true; document: "purchase"; party: InvoiceParty | null; lines: InvoiceLine[] }
  | { ok: true; document: "expense"; expense: ExpenseDraft }
  | { ok: true; document: "amazon-csv"; count: number; expenses: number; note: string }
  | { ok: false; error: string }
  | null

export type InvoiceSaveState = { ok: true; added: number; skipped: number } | { ok: false; error: string } | null

export async function readPrintenInvoice(_previous: InvoiceReadState, formData: FormData): Promise<InvoiceReadState> {
  if (!(await hasOfficeSession())) return { ok: false, error: "Нет доступа." }
  const file = formData.get("invoice")
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Выберите PDF, фото JPEG, скриншот или CSV Amazon." }
  if (file.size > MAX_BYTES) return { ok: false, error: "Файл больше 8 МБ." }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (isAmazonTransactionCsv(bytes)) {
    const rows = parseAmazonTransactionCsv(decodeAmazonCsv(bytes))
    if (rows.length === 0) return { ok: false, error: "В CSV Amazon нет строк транзакций." }
    const expenses = rows.filter((row) => row.expense && row.ledgerParty)
    return {
      ok: true,
      document: "amazon-csv",
      count: rows.length,
      expenses: expenses.length,
      note: `Amazon CSV: ${rows.length} строк. В расходы попадут ${expenses.length} строк комиссий, FBA, рекламы и списаний с карты. Выплаты не расход.`,
    }
  }
  const kind = expenseUploadKind(bytes)
  if (kind === "heic") return { ok: false, error: "Фото iPhone в HEIC. Сохраните его как JPEG." }
  if (!kind) return { ok: false, error: "Нужен PDF, JPEG или PNG." }
  let rows: string[]
  try {
    rows = kind === "pdf" ? await invoiceRowsFromPdf(bytes) : await invoiceRowsFromImage(bytes)
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "not-pdf") return { ok: false, error: "Это не PDF." }
    return { ok: false, error: kind === "pdf" ? "Не удалось прочитать PDF." : "Не удалось прочитать фото." }
  }
  if (rows.length === 0) {
    return {
      ok: false,
      error: kind === "pdf"
        ? "В PDF нет текста. Нужна накладная, из которой можно скопировать текст, а не снимок."
        : "На фото не видно текста. Снимите счёт целиком, ровно и при хорошем свете.",
    }
  }
  const expense = parseExpenseDocument(rows)
  if (expense.ok) return { ok: true, document: "expense", expense: expense.expense }
  const shipping = parseDhlExpense(rows, file.name)
  if (shipping) {
    if (shipping.ok) return { ok: true, document: "expense", expense: shipping.expense }
    return shipping
  }
  const year = Number(todayInBerlin().slice(0, 4))
  const entries = await listLedgerEntries()
  const purchase = parsePurchaseDocument(rows, knownPurchaseNames(entries, null), year, knownPurchasePrices(entries))
  if (!purchase.ok) {
    const bill = parseBillExpense(rows)
    if (bill.ok) return { ok: true as const, document: "expense" as const, expense: bill.expense }
    if (bill.error.startsWith("В накладной нет позиций")) return purchase
    return bill
  }
  const names = await readPrintenNames()
  const lines = purchase.party
    ? purchase.lines.map((line) => ({ ...line, item: printenDisplayName(purchase.party ?? "", line.item, names) }))
    : purchase.lines
  return { ok: true, document: "purchase", party: purchase.party, lines }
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
  if (items.length === 0) return { ok: false, error: "Нет позиций для записи." }
  if (items.length > 400) return { ok: false, error: "В файле слишком много строк для одной накладной." }
  if (new Set([dates.length, items.length, quantities.length, units.length, amounts.length]).size !== 1) {
    return { ok: false, error: "Накладная читается заново. Загрузите PDF ещё раз." }
  }
  const names = await readPrintenNames()
  const known = knownPurchaseNames(await listLedgerEntries(), party as InvoiceParty)
  const purchases: Array<{ date: string; party: string; item: string; quantity: number; amount: number; unit: number }> = []
  for (let index = 0; index < items.length; index += 1) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dates[index]) ? dates[index] : fallback
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Укажите дату накладной." }
    const item = items[index].trim()
    if (!item || item.length > 120) return { ok: false, error: "В строке нет названия товара." }
    const quantity = Number(quantities[index])
    const unit = Number(units[index])
    const amount = Number(amounts[index])
    if (!purchaseLineHolds(quantity, unit, amount)) return { ok: false, error: "Строка накладной не сходится." }
    const key = looseKey(item)
    const hits = known.filter((name) => looseKey(name) === key)
    const named = printenDisplayName(
      party,
      hits.includes(item) ? item : (hits.sort((left, right) => right.length - left.length)[0] ?? item),
      names,
    )
    if (!isPrintenItem(named) && hits.length === 0) {
      return { ok: false, error: "В закупки пекарни попадают Printen и товары, которые у неё уже были." }
    }
    purchases.push({ date, party, item: named, quantity, unit, amount: Math.round(amount * 100) / 100 })
  }
  const saved = await addLedgerPurchases(purchases)
  if (!saved.ok) return saved
  revalidatePath("/ledger")
  revalidatePath("/printen")
  return saved
}

export async function savePrintenExpense(_previous: InvoiceSaveState, formData: FormData): Promise<InvoiceSaveState> {
  if (!(await hasOfficeSession())) return { ok: false, error: "Нет доступа." }
  const uploaded = formData.get("invoice")
  const bytes = uploaded instanceof File && uploaded.size > 0 ? new Uint8Array(await uploaded.arrayBuffer()) : null
  if (bytes && bytes.byteLength > MAX_BYTES) return { ok: false, error: "Файл больше 8 МБ." }
  if (bytes && isAmazonTransactionCsv(bytes)) {
    const rows = parseAmazonTransactionCsv(decodeAmazonCsv(bytes)).filter((row) => row.expense && row.ledgerParty)
    if (rows.length === 0) return { ok: false, error: "В CSV Amazon нет расходных строк." }
    const current = await listLedgerEntries()
    let added = 0
    let skipped = 0
    for (const row of rows) {
      const party = row.ledgerParty!
      const item = (row.description && row.description !== "---" ? row.description : row.type).slice(0, 120)
      const samePayment = current.find(
        (entry) => entry.kind === "expense" && entry.party === party && entry.sort === row.date && entry.amount === row.amount && entry.item === item,
      )
      if (samePayment) {
        skipped += 1
        continue
      }
      const id = crypto.randomUUID()
      if (!(await savePrintenDocument(id, bytes))) return { ok: false, error: "Не удалось сохранить файл счёта." }
      const saved = await addLedgerEntry({ id, kind: "expense", date: row.date, party, item, quantity: null, amount: row.amount, documentId: id })
      if (!saved.ok) return saved
      current.push({
        id,
        kind: "expense",
        sort: row.date,
        label: row.date,
        party,
        item,
        quantity: null,
        unitPrice: null,
        amount: row.amount,
        documentId: id,
      })
      added += 1
    }
    revalidatePath("/ledger")
    revalidatePath("/printen")
    return { ok: true, added, skipped }
  }
  const date = String(formData.get("date") ?? "")
  const party = String(formData.get("party") ?? "")
  const item = String(formData.get("item") ?? "").trim()
  const amount = Math.round(Number(formData.get("amount")) * 100) / 100
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "В счёте нет даты оплаты." }
  if (!(EXPENSE_PARTIES as readonly string[]).includes(party)) return { ok: false, error: "Не понял рубрику расхода." }
  if (!item || item.length > 120) return { ok: false, error: "В счёте нет названия." }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return { ok: false, error: "В счёте нет итоговой суммы." }
  if (bytes && expenseUploadKind(bytes) === "heic") return { ok: false, error: "Фото iPhone в HEIC. Сохраните его как JPEG." }
  if (bytes && !expenseUploadKind(bytes)) return { ok: false, error: "Нужен PDF, JPEG, PNG или CSV Amazon не больше 8 МБ." }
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
