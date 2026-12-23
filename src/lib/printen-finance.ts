import { matchAuszug, type AuszugLine, type AuszugReceipt } from "./finance-auszug.ts"
import { lineColumn, type BankLine } from "./finance-bank.ts"
import type { LedgerEntry } from "./printen-ledger-types.ts"
import { receiptVat, type ReceiptCategory } from "./receipt-sort.ts"
import { PRINTEN_QUARTER, PRINTEN_QUARTER_MONTHS, printenMonthKey } from "./printen-period.ts"

export const PRINTEN_RECEIPT_CATEGORIES = ["printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung"] as const

export type PrintenFinanceReceipt = AuszugReceipt & {
  category: ReceiptCategory
}

export type PrintenFinanceLine = BankLine & {
  id: string
  amount?: number
  direction?: "in" | "out"
  counterparty?: string
  purpose?: string
}

export function printenReceiptVisible(category: string) {
  return (PRINTEN_RECEIPT_CATEGORIES as readonly string[]).includes(category)
}

export function printenFinanceEntries(
  lines: readonly PrintenFinanceLine[],
  receipts: readonly PrintenFinanceReceipt[],
): LedgerEntry[] {
  const columnLines = lines.filter((line) => lineColumn(line) === "printen" && line.private !== true && line.signed < 0)
  const visibleReceipts = receipts.filter((receipt) => printenReceiptVisible(receipt.category))
  const matched = matchAuszug(columnLines as AuszugLine[], visibleReceipts)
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
  receipts: readonly { date: string; category: string; gross: number }[],
  year: number,
  period = "all",
) {
  return roundMoney(
    receipts
      .filter((receipt) => printenReceiptVisible(receipt.category) && receipt.date.startsWith(`${year}-`) && inVatPeriod(receipt.date, period))
      .reduce((sum, receipt) => sum + receiptVat(receipt.gross, receipt.category as ReceiptCategory).vat, 0),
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
