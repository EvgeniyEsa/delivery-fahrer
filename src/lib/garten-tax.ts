import { auszugKfzInsurance } from "./finance-auszug.ts"
import { lineColumn, type BankLine } from "./finance-bank.ts"
import { receiptVat, type ReceiptCategory, type ReceiptVatRate } from "./receipt-sort.ts"

export type GartenTaxLine = BankLine & {
  receiptCategory?: ReceiptCategory
  receiptRate?: ReceiptVatRate
}

export type GartenTaxMonth = {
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

export function gartenTaxRate(line: { counterparty?: string; purpose?: string }, receiptCategory?: ReceiptCategory, receiptRate?: ReceiptVatRate) {
  if (auszugKfzInsurance(line)) return 0
  if (receiptRate != null) return receiptRate
  if (receiptCategory) return receiptVat(1, receiptCategory).rate
  const text = `${line.counterparty ?? ""} ${line.purpose ?? ""}`.toLowerCase()
  if (/lohn|gehalt|gartenlohn|flüster|fluester/.test(text)) return 0
  if (/gebühr für|gebuehr fuer|kartenlieferung|entgelt|kontof/.test(text)) return 0
  return 19
}

export function gartenTaxMonths(input: {
  year: number
  months: Array<{ month: string; income: number; expenses: number }>
  lines: readonly GartenTaxLine[]
}) {
  const year = String(input.year)
  return input.months
    .filter((month) => month.month.startsWith(`${year}-`))
    .map((month) => {
      const lines = input.lines.filter((line) => line.date.startsWith(month.month) && countedGartenExpense(line))
      let expenseVat19 = 0
      let expenseVat7 = 0
      for (const line of lines) {
        const gross = Math.abs(line.signed)
        const rate = gartenTaxRate(line, line.receiptCategory, line.receiptRate)
        const vat = vatOf(gross, rate)
        if (rate === 19) expenseVat19 = roundMoney(expenseVat19 + vat)
        if (rate === 7) expenseVat7 = roundMoney(expenseVat7 + vat)
      }
      const salesVat = vatOf(month.income, 19)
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

export function gartenAfterTax(rows: readonly GartenTaxMonth[]) {
  return roundMoney(rows.reduce((sum, row) => sum + row.afterTax, 0))
}

function countedGartenExpense(line: GartenTaxLine) {
  return line.signed < 0 && line.private !== true && lineColumn(line) === "garten"
}

function vatOf(gross: number, rate: 0 | 7 | 19) {
  if (!rate || !gross) return 0
  const net = roundMoney((gross * 100) / (100 + rate))
  return roundMoney(gross - net)
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
