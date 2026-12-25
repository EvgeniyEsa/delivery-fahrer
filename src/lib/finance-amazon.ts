import { amazonOrdersTotal } from "./amazon-sp-order-view.ts"
import { auszugIsInvestment } from "./finance-auszug.ts"
import { auszugPaypalTransactionFee, auszugPaypalTransfer } from "./paypal-fsr.ts"
import { lineColumn, type BankLine, type FinanceColumn } from "./finance-bank.ts"
import type { FinanceColumnId } from "./finance-expand.ts"
import { financeDateInPeriod, periodFinance, type FinanceQuarter } from "./finance-quarter.ts"

export type AmazonIncomeOrder = {
  date: string
  status: string
  amount: string | null
  currency: string
}

export type FinanceAmazonMonth = {
  month: string
  income: number
  expenses: number
  result: number
}

export type FinanceAmazonMonthColumns = {
  month: string
  lieferung: number
  garten: number
  printen: number
  gartenIncome: number
  lieferungIncome: number
  amazonIncome: number
}

export type FinanceAmazonResult = {
  income: number
  expenses: number
  result: number
  orderCount: number
  gartenIncome: number
  lieferungIncome: number
  amazonIncome: number
  columns: Record<FinanceColumn, number>
  months: FinanceAmazonMonth[]
  monthColumns: FinanceAmazonMonthColumns[]
}

export function financeAmazonResult(input: {
  year: number
  quarter?: FinanceQuarter
  orders: readonly AmazonIncomeOrder[]
  lines: readonly BankLine[]
}): FinanceAmazonResult {
  const year = String(input.year)
  const period = periodFinance(input.year, input.quarter ?? 0)
  const orders = input.orders.filter((order) => financeDateInPeriod(order.date, period) && countedOrder(order))
  const yearLines = input.lines.filter((line) => financeDateInPeriod(line.date, period))
  const lines = yearLines.filter((line) => countedExpense(line))
  const stornoLines = yearLines.filter((line) => stornoCancelsExpense(line))
  const incomeLines = yearLines.filter((line) => countedGartenIncome(line))
  const lieferungLines = yearLines.filter((line) => countedLieferungIncome(line))
  const feeLines = yearLines.filter((line) => auszugPaypalTransactionFee(line) && lineColumn(line) === "lieferung")
  const amazonIncome = amazonOrdersTotal(orders)
  const gartenIncome = incomeTotal(incomeLines)
  const lieferungIncome = roundMoney(incomeTotal(lieferungLines) + incomeTotal(feeLines))
  const income = roundMoney(lieferungIncome + gartenIncome + amazonIncome)
  const columns = {
    lieferung: expenseAfterStorno(lines, stornoLines, "lieferung"),
    garten: expenseAfterStorno(lines, stornoLines, "garten"),
    printen: expenseAfterStorno(lines, stornoLines, "printen"),
  }
  const expenses = roundMoney(columns.lieferung + columns.garten + columns.printen)
  const monthKeys = [...new Set([...orders.map((order) => order.date.slice(0, 7)), ...lines.map((line) => line.date.slice(0, 7)), ...incomeLines.map((line) => line.date.slice(0, 7)), ...lieferungLines.map((line) => line.date.slice(0, 7)), ...feeLines.map((line) => line.date.slice(0, 7))])]
    .filter((month) => month.startsWith(`${year}-`) && financeDateInPeriod(`${month}-01`, period))
    .sort()
  const months = monthKeys.map((month) => {
    const monthIncome = roundMoney(
      amazonOrdersTotal(orders.filter((order) => order.date.startsWith(month)))
      + incomeTotal(incomeLines.filter((line) => line.date.startsWith(month)))
      + incomeTotal(lieferungLines.filter((line) => line.date.startsWith(month)))
      + incomeTotal(feeLines.filter((line) => line.date.startsWith(month))),
    )
    const monthExpenses = roundMoney(
      expenseTotal(lines.filter((line) => line.date.startsWith(month)))
      - incomeTotal(stornoLines.filter((line) => line.date.startsWith(month))),
    )
    return {
      month,
      income: monthIncome,
      expenses: monthExpenses,
      result: roundMoney(monthIncome - monthExpenses),
    }
  })
  const monthColumns = monthKeys.map((month) => {
    const monthLines = lines.filter((line) => line.date.startsWith(month))
    return {
      month,
      lieferung: expenseAfterStorno(monthLines, stornoLines.filter((line) => line.date.startsWith(month)), "lieferung"),
      garten: expenseAfterStorno(monthLines, stornoLines.filter((line) => line.date.startsWith(month)), "garten"),
      printen: expenseAfterStorno(monthLines, stornoLines.filter((line) => line.date.startsWith(month)), "printen"),
      gartenIncome: incomeTotal(incomeLines.filter((line) => line.date.startsWith(month))),
      lieferungIncome: roundMoney(incomeTotal(lieferungLines.filter((line) => line.date.startsWith(month))) + incomeTotal(feeLines.filter((line) => line.date.startsWith(month)))),
      amazonIncome: amazonOrdersTotal(orders.filter((order) => order.date.startsWith(month))),
    }
  })
  return {
    income,
    expenses,
    result: roundMoney(income - expenses),
    orderCount: orders.length,
    gartenIncome,
    lieferungIncome,
    amazonIncome,
    columns,
    months,
    monthColumns,
  }
}

export function scopeFinanceAmazonResult(result: FinanceAmazonResult, open: FinanceColumnId | null): FinanceAmazonResult {
  if (!open) return result
  const expenses = result.columns[open]
  const income = open === "printen" ? result.amazonIncome : open === "garten" ? result.gartenIncome : open === "lieferung" ? result.lieferungIncome : result.income
  const orderCount = open === "printen" ? result.orderCount : 0
  const columns = {
    lieferung: open === "lieferung" ? result.columns.lieferung : 0,
    garten: open === "garten" ? result.columns.garten : 0,
    printen: open === "printen" ? result.columns.printen : 0,
  }
  const months = result.months.map((month) => {
    const split = (result.monthColumns ?? []).find((row) => row.month === month.month)
    const monthExpenses = split ? split[open] : open === "printen" ? month.expenses : 0
    const monthIncome = open === "printen"
      ? split?.amazonIncome ?? 0
      : open === "garten"
        ? split?.gartenIncome ?? 0
        : open === "lieferung"
          ? split?.lieferungIncome ?? 0
          : month.income
    return {
      month: month.month,
      income: monthIncome,
      expenses: monthExpenses,
      result: roundMoney(monthIncome - monthExpenses),
    }
  }).filter((month) => month.income !== 0 || month.expenses !== 0)
  return {
    income,
    expenses,
    result: roundMoney(income - expenses),
    orderCount,
    gartenIncome: open === "garten" ? result.gartenIncome : 0,
    lieferungIncome: open === "lieferung" || open == null ? result.lieferungIncome : 0,
    amazonIncome: open === "printen" || open == null ? result.amazonIncome : 0,
    columns,
    months,
    monthColumns: result.monthColumns,
  }
}

function countedOrder(order: AmazonIncomeOrder) {
  if (order.status === "Canceled" || order.status === "Cancelled") return false
  if (!order.amount) return false
  return Number.isFinite(Number(order.amount))
}

function countedExpense(line: BankLine) {
  return line.signed < 0 && line.private !== true && line.storno !== true && !auszugPaypalTransfer(line) && !auszugPaypalTransactionFee(line)
}

function stornoCredit(line: BankLine) {
  return line.signed > 0 && line.storno === true && line.private !== true
}

function stornoCancelsExpense(line: BankLine) {
  return stornoCredit(line) && /erhaltene rückzahlungen|erhaltene ruckzahlungen/i.test(line.purpose ?? "")
}

function countedGartenIncome(line: BankLine) {
  return countedColumnIncome(line, "garten")
}

function countedLieferungIncome(line: BankLine) {
  return countedColumnIncome(line, "lieferung")
}

function countedColumnIncome(line: BankLine, column: FinanceColumn) {
  return line.signed > 0 && line.private !== true && line.storno !== true && lineColumn(line) === column && !auszugPaypalTransfer(line) && !auszugIsInvestment({
    signed: line.signed,
    investment: line.investment,
    counterparty: line.counterparty ?? "",
    purpose: line.purpose ?? "",
    reference: line.reference,
  })
}

function incomeTotal(lines: readonly BankLine[]) {
  return roundMoney(lines.reduce((sum, line) => sum + line.signed, 0))
}

function expenseTotal(lines: readonly BankLine[]) {
  return roundMoney(lines.reduce((sum, line) => sum + Math.abs(line.signed), 0))
}

function expenseAfterStorno(lines: readonly BankLine[], stornoLines: readonly BankLine[], column: FinanceColumn) {
  return roundMoney(
    expenseTotal(lines.filter((line) => lineColumn(line) === column))
    - incomeTotal(stornoLines.filter((line) => lineColumn(line) === column)),
  )
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
