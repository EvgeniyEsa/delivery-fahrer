import { amazonOrdersTotal } from "./amazon-sp-order-view.ts"
import { lineColumn, type BankLine, type FinanceColumn } from "./finance-bank.ts"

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

export type FinanceAmazonResult = {
  income: number
  expenses: number
  result: number
  orderCount: number
  columns: Record<FinanceColumn, number>
  months: FinanceAmazonMonth[]
}

export function financeAmazonResult(input: {
  year: number
  orders: readonly AmazonIncomeOrder[]
  lines: readonly BankLine[]
}): FinanceAmazonResult {
  const year = String(input.year)
  const orders = input.orders.filter((order) => order.date.startsWith(year) && countedOrder(order))
  const lines = input.lines.filter((line) => line.date.startsWith(year) && countedExpense(line))
  const income = amazonOrdersTotal(orders)
  const columns = {
    lieferung: expenseTotal(lines.filter((line) => lineColumn(line) === "lieferung")),
    garten: expenseTotal(lines.filter((line) => lineColumn(line) === "garten")),
    printen: expenseTotal(lines.filter((line) => lineColumn(line) === "printen")),
  }
  const expenses = roundMoney(columns.lieferung + columns.garten + columns.printen)
  const months = [...new Set([...orders.map((order) => order.date.slice(0, 7)), ...lines.map((line) => line.date.slice(0, 7))])]
    .filter((month) => month.startsWith(`${year}-`))
    .sort()
    .map((month) => {
      const monthIncome = amazonOrdersTotal(orders.filter((order) => order.date.startsWith(month)))
      const monthExpenses = expenseTotal(lines.filter((line) => line.date.startsWith(month)))
      return {
        month,
        income: monthIncome,
        expenses: monthExpenses,
        result: roundMoney(monthIncome - monthExpenses),
      }
    })
  return {
    income,
    expenses,
    result: roundMoney(income - expenses),
    orderCount: orders.length,
    columns,
    months,
  }
}

function countedOrder(order: AmazonIncomeOrder) {
  if (order.status === "Canceled" || order.status === "Cancelled") return false
  if (!order.amount) return false
  return Number.isFinite(Number(order.amount))
}

function countedExpense(line: BankLine) {
  return line.signed < 0 && line.private !== true
}

function expenseTotal(lines: readonly BankLine[]) {
  return roundMoney(lines.reduce((sum, line) => sum + Math.abs(line.signed), 0))
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
