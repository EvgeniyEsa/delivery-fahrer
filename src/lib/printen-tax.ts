import { auszugKfzInsurance } from "./finance-auszug.ts"
import { lineColumn, type BankLine } from "./finance-bank.ts"
import { receiptVat, type ReceiptCategory, type ReceiptVatRate } from "./receipt-sort.ts"

export type PrintenTaxLine = BankLine & {
  receiptCategory?: ReceiptCategory
  receiptRate?: ReceiptVatRate
}

export type PrintenTaxMonth = {
  month: string
  income: number
  expenses: number
  salesVat: number
  expenseVat19: number
  expenseVat7: number
  tax: number
  beforeTax: number
  afterTax: number
}

export function printenTaxRate(line: { counterparty?: string; purpose?: string }, receiptCategory?: ReceiptCategory, receiptRate?: ReceiptVatRate) {
  if (auszugKfzInsurance(line)) return 0
  if (receiptRate != null) return receiptRate
  if (receiptCategory) return receiptVat(1, receiptCategory).rate
  const text = `${line.counterparty ?? ""} ${line.purpose ?? ""}`.toLowerCase()
  if (/übertrag|uebertrag|umbuchung|eigen/.test(text)) return 0
  if (/gebühr für|gebuehr fuer|kartenlieferung|entgelt|kontof/.test(text)) return 0
  if (/dhl|deutsche post|versand|amazon|lizenz|license|interseroh|karton|verpack|ips|aliexpress|obi|ebay|pack/.test(text)) return 19
  if (/heidb|kockartz|printen|lebkuchen|bäck|back|rewe|metro/.test(text)) return 7
  return 19
}

export function printenTaxLinesFromAmazonInvoices(
  lines: readonly PrintenTaxLine[],
  receipts: readonly { date: string; category: string; gross: number; column?: string; rate?: ReceiptVatRate }[],
) {
  const next = [...lines]
  for (const receipt of receipts) {
    if (receipt.category !== "gebuehr" && receipt.category !== "werbung" && receipt.category !== "fba") continue
    if (receipt.column && receipt.column !== "printen") continue
    const gross = roundMoney(receipt.gross)
    if (!(gross > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(receipt.date)) continue
    const month = receipt.date.slice(0, 7)
    const already = next.some(
      (line) =>
        line.signed < 0 &&
        line.private !== true &&
        lineColumn(line) === "printen" &&
        line.date.startsWith(month) &&
        Math.abs(Math.abs(line.signed) - gross) < 0.001,
    )
    if (already) continue
    next.push({
      date: receipt.date,
      signed: -gross,
      counterparty: "Amazon",
      purpose: receipt.category === "werbung" ? "Amazon Werbung" : receipt.category === "fba" ? "Amazon FBA" : "Amazon Gebühren",
      column: "printen",
      printenExpense: true,
      receiptCategory: receipt.category as ReceiptCategory,
      receiptRate: receipt.rate,
    })
  }
  return next
}

export function printenTaxMonths(input: {
  year: number
  months: Array<{ month: string; income: number; expenses: number }>
  lines: readonly PrintenTaxLine[]
}) {
  const year = String(input.year)
  return input.months
    .filter((month) => month.month.startsWith(`${year}-`))
    .map((month) => {
      const lines = input.lines.filter((line) => line.date.startsWith(month.month) && countedPrintenExpense(line))
      let expenseVat19 = 0
      let expenseVat7 = 0
      for (const line of lines) {
        const gross = Math.abs(line.signed)
        const rate = printenTaxRate(line, line.receiptCategory, line.receiptRate)
        const vat = vatOf(gross, rate)
        if (rate === 19) expenseVat19 = roundMoney(expenseVat19 + vat)
        if (rate === 7) expenseVat7 = roundMoney(expenseVat7 + vat)
      }
      const salesVat = vatOf(month.income, 7)
      const tax = roundMoney(salesVat - expenseVat19 - expenseVat7)
      const beforeTax = roundMoney(month.income - month.expenses)
      return {
        month: month.month,
        income: month.income,
        expenses: month.expenses,
        salesVat,
        expenseVat19,
        expenseVat7,
        tax,
        beforeTax,
        afterTax: roundMoney(beforeTax - tax),
      }
    })
}

function countedPrintenExpense(line: PrintenTaxLine) {
  return line.signed < 0 && line.private !== true && lineColumn(line) === "printen"
}

function vatOf(gross: number, rate: 0 | 7 | 19) {
  if (!rate || !gross) return 0
  const net = roundMoney((gross * 100) / (100 + rate))
  return roundMoney(gross - net)
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
