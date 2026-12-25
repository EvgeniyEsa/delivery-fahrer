import { applyManualAuszugLinks, type AuszugReceiptLinks } from "./auszug-receipt-link.ts"
import { matchAuszug, type AuszugLine, type AuszugReceipt } from "./finance-auszug.ts"
import { lineColumn, type BankLine } from "./finance-bank.ts"
import type { LedgerEntry } from "./printen-ledger-types.ts"
import { isReceiptVatRate, receiptVat, type ReceiptCategory, type ReceiptVatRate } from "./receipt-sort.ts"
import { PRINTEN_QUARTER, PRINTEN_QUARTER_MONTHS, printenMonthKey } from "./printen-period.ts"

export const PRINTEN_RECEIPT_CATEGORIES = ["printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung", "fba"] as const

export type PrintenFinanceReceipt = AuszugReceipt & {
  category: ReceiptCategory
  column?: string
}

export type PrintenFinanceLine = BankLine & {
  id: string
  amount?: number
  direction?: "in" | "out"
  counterparty?: string
  purpose?: string
}

export function printenReceiptVisible(category: string, column?: string) {
  if (column && column !== "printen") return false
  return (PRINTEN_RECEIPT_CATEGORIES as readonly string[]).includes(category)
}

export function printenFinanceEntries(
  lines: readonly PrintenFinanceLine[],
  receipts: readonly PrintenFinanceReceipt[],
  links: AuszugReceiptLinks = {},
): LedgerEntry[] {
  const columnLines = lines.filter((line) => lineColumn(line) === "printen" && line.private !== true && line.signed < 0)
  const visibleReceipts = receipts.filter((receipt) => printenReceiptVisible(receipt.category, receipt.column))
  const matched = applyManualAuszugLinks(matchAuszug(columnLines as AuszugLine[], visibleReceipts), links, visibleReceipts)
  const receiptById = new Map(visibleReceipts.map((receipt) => [receipt.id, receipt]))
  const receiptByLine = new Map(matched.lines.map((line) => [line.id, line.receiptId]))
  return columnLines.map((line) => {
    const receipt = receiptById.get(receiptByLine.get(line.id) ?? "")
    const text = `${line.counterparty ?? ""} ${line.purpose ?? ""}`
    const purchase = receipt ? receipt.category === "printen" : bakeryPayment(text)
    const party = (line.counterparty ?? "").trim() || (purchase ? "Пекарня" : "Расход")
    const item = (line.purpose ?? "").trim() || party
    return {
      id: line.id,
      kind: purchase ? "purchase" : "expense",
      sort: line.date,
      label: line.date,
      party,
      item,
      quantity: null,
      unitPrice: null,
      amount: roundMoney(Math.abs(line.signed)),
      documentId: receipt?.id ?? null,
    }
  })
}

export const PRINTEN_ADS_PARTY = "Реклама Amazon"

export function printenLedgerAdExpenses(
  ledger: readonly LedgerEntry[],
  accountEntries: readonly Pick<LedgerEntry, "kind" | "sort" | "amount">[],
): LedgerEntry[] {
  const taken = new Set(
    accountEntries
      .filter((entry) => entry.kind === "expense")
      .map((entry) => `${entry.sort}|${roundMoney(entry.amount)}`),
  )
  const added: LedgerEntry[] = []
  for (const entry of ledger) {
    if (entry.kind !== "expense" || entry.party !== PRINTEN_ADS_PARTY) continue
    const amount = roundMoney(entry.amount)
    if (!(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.sort)) continue
    const key = `${entry.sort}|${amount}`
    if (taken.has(key)) continue
    taken.add(key)
    added.push({
      ...entry,
      kind: "expense",
      party: PRINTEN_ADS_PARTY,
      amount,
    })
  }
  return added
}

export function printenAccountEntries(
  lines: readonly PrintenFinanceLine[],
  receipts: readonly PrintenFinanceReceipt[],
  ledger: readonly LedgerEntry[],
  links: AuszugReceiptLinks = {},
): LedgerEntry[] {
  const fromAuszug = printenFinanceEntries(lines, receipts, links)
  return [...fromAuszug, ...printenLedgerAdExpenses(ledger, fromAuszug)]
}

export function printenAccountVatRows(
  receipts: readonly { date: string; category: string; gross: number }[],
  ledger: readonly LedgerEntry[],
) {
  const rows = receipts.map((receipt) => ({ date: receipt.date, category: receipt.category, gross: receipt.gross }))
  const covered = new Set(
    receipts
      .filter((receipt) => receipt.category === "werbung")
      .map((receipt) => `${receipt.date}|${roundMoney(receipt.gross)}`),
  )
  for (const entry of ledger) {
    if (entry.kind !== "expense" || entry.party !== PRINTEN_ADS_PARTY) continue
    const gross = roundMoney(entry.amount)
    if (!(gross > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.sort)) continue
    const key = `${entry.sort}|${gross}`
    if (covered.has(key)) continue
    covered.add(key)
    rows.push({ date: entry.sort, category: "werbung", gross })
  }
  return rows
}

export function printenFinanceTotals(entries: readonly { kind: string; amount: number }[]) {
  const purchases = roundMoney(entries.filter((entry) => entry.kind === "purchase").reduce((sum, entry) => sum + entry.amount, 0))
  const expenses = roundMoney(entries.filter((entry) => entry.kind === "expense").reduce((sum, entry) => sum + entry.amount, 0))
  return { purchases, expenses, spent: roundMoney(purchases + expenses) }
}

export function printenAccountProfit(sales: number, spent: number) {
  return roundMoney(sales - spent)
}

export function printenVatYear(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now).slice(0, 4))
}

export function printenReceiptVatTotal(
  receipts: readonly { date: string; category: string; gross: number; rate?: ReceiptVatRate }[],
  year: number,
  period = "all",
) {
  return roundMoney(
    receipts
      .filter((receipt) => printenReceiptVisible(receipt.category, "column" in receipt ? String(receipt.column ?? "") : "") && receipt.date.startsWith(`${year}-`) && inVatPeriod(receipt.date, period))
      .reduce((sum, receipt) => sum + receiptVat(receipt.gross, receipt.category as ReceiptCategory, isReceiptVatRate(receipt.rate) ? receipt.rate : undefined).vat, 0),
  )
}

function inVatPeriod(date: string, period: string) {
  if (period === "all") return true
  const month = printenMonthKey(date)
  if (period === PRINTEN_QUARTER) return (PRINTEN_QUARTER_MONTHS as readonly string[]).includes(month)
  return month === period
}

function bakeryPayment(text: string) {
  return /printen|printe|m[oö]ppchen|verpackung|folding\s+box/i.test(text)
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
