import type { FinanceAmazonMonth, FinanceAmazonMonthColumns } from "./finance-amazon.ts"
import { lineColumn, type BankLine } from "./finance-bank.ts"
import { gartenTaxMonths, type GartenTaxMonth } from "./garten-tax.ts"
import { printenTaxMonths, type PrintenTaxLine, type PrintenTaxMonth } from "./printen-tax.ts"
import { auszugKfzInsurance } from "./finance-auszug.ts"
import { auszugPaypalTransactionFee } from "./paypal-fsr.ts"
import { receiptVat, type ReceiptCategory, type ReceiptVatRate } from "./receipt-sort.ts"

export type CombinedTaxLine = BankLine & {
  receiptCategory?: ReceiptCategory
  receiptRate?: ReceiptVatRate
}

export type CombinedTaxMonth = {
  month: string
  income: number
  expenses: number
  salesVat7: number
  salesVat19: number
  expenseVat19: number
  expenseVat7: number
  tax: number
  beforeTax: number
  afterTax: number
}

export function broetliTaxRate(line: { counterparty?: string; purpose?: string }, receiptCategory?: ReceiptCategory, receiptRate?: ReceiptVatRate) {
  if (auszugKfzInsurance(line)) return 0
  if (receiptRate != null) return receiptRate
  if (receiptCategory) return receiptVat(1, receiptCategory).rate
  const text = `${line.counterparty ?? ""} ${line.purpose ?? ""}`.toLowerCase()
  if (/gebühr für|gebuehr fuer|kartenlieferung|entgelt|kontof/.test(text)) return 0
  if (/tankstelle|aral|shell|esso|fuel|dhl|deutsche post|versand/.test(text)) return 19
  return 7
}

export function broetliTaxMonths(input: {
  year: number
  months: Array<{ month: string; income: number; expenses: number }>
  lines: readonly CombinedTaxLine[]
}) {
  const year = String(input.year)
  return input.months
    .filter((month) => month.month.startsWith(`${year}-`))
    .map((month) => {
      const lines = input.lines.filter((line) => line.date.startsWith(month.month) && countedBroetliExpense(line))
      let expenseVat19 = 0
      let expenseVat7 = 0
      for (const line of lines) {
        const gross = Math.abs(line.signed)
        const rate = broetliTaxRate(line, line.receiptCategory, line.receiptRate)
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

export function combinedTaxMonths(input: {
  year: number
  months: readonly FinanceAmazonMonth[]
  monthColumns: readonly FinanceAmazonMonthColumns[]
  lines: readonly PrintenTaxLine[]
}) {
  const broetli = broetliTaxMonths({
    year: input.year,
    months: input.monthColumns.map((month) => ({ month: month.month, income: month.lieferungIncome, expenses: month.lieferung })),
    lines: input.lines,
  })
  const garten = gartenTaxMonths({
    year: input.year,
    months: input.monthColumns.map((month) => ({ month: month.month, income: month.gartenIncome, expenses: month.garten })),
    lines: input.lines,
  })
  const printen = printenTaxMonths({
    year: input.year,
    months: input.monthColumns.map((month) => ({ month: month.month, income: month.amazonIncome, expenses: month.printen })),
    lines: input.lines,
  })
  return input.months
    .filter((month) => month.month.startsWith(`${input.year}-`))
    .map((month) => {
      const broetliRow = findMonth(broetli, month.month)
      const gartenRow = findMonth(garten, month.month)
      const printenRow = findMonth(printen, month.month)
      const salesVat7 = roundMoney((broetliRow?.salesVat ?? 0) + (printenRow?.salesVat ?? 0))
      const salesVat19 = gartenRow?.salesVat ?? 0
      const expenseVat19 = roundMoney((broetliRow?.expenseVat19 ?? 0) + (gartenRow?.expenseVat19 ?? 0) + (printenRow?.expenseVat19 ?? 0))
      const expenseVat7 = roundMoney((broetliRow?.expenseVat7 ?? 0) + (gartenRow?.expenseVat7 ?? 0) + (printenRow?.expenseVat7 ?? 0))
      const tax = roundMoney((broetliRow?.tax ?? 0) + (gartenRow?.tax ?? 0) + (printenRow?.tax ?? 0))
      const beforeTax = roundMoney(month.income - month.expenses)
      return {
        month: month.month,
        income: month.income,
        expenses: month.expenses,
        salesVat7,
        salesVat19,
        expenseVat19,
        expenseVat7,
        tax,
        beforeTax,
        afterTax: roundMoney(beforeTax - tax),
      }
    })
}

export function combinedAfterTax(rows: readonly CombinedTaxMonth[]) {
  return roundMoney(rows.reduce((sum, row) => sum + row.afterTax, 0))
}

function findMonth<T extends { month: string }>(rows: readonly T[], month: string) {
  return rows.find((row) => row.month === month)
}

function countedBroetliExpense(line: CombinedTaxLine) {
  return line.signed < 0 && line.private !== true && line.storno !== true && lineColumn(line) === "lieferung" && !auszugPaypalTransactionFee(line)
}

function vatOf(gross: number, rate: 0 | 7 | 19) {
  if (!rate || !gross) return 0
  const net = roundMoney((gross * 100) / (100 + rate))
  return roundMoney(gross - net)
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
