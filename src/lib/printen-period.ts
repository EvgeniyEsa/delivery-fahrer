import { amazonOrdersTotal } from "./amazon-sp-order-view.ts"
import { roundMoney } from "./invoice-math.ts"

export const PRINTEN_QUARTER = "2026-q4"
export const PRINTEN_QUARTER_MONTHS = ["2026-10", "2026-11", "2026-12"] as const

export type PrintenPeriodTotals = {
  purchases: number
  expenses: number
  spent: number
  sales: number
  netProfit: number
}

export type PrintenPeriodOrder = {
  date: string
  status: string
  amount: string | null
  currency: string
}

export type PrintenPeriodEntry = {
  kind: string
  sort: string
  amount: number
}

export function printenMonthKey(value: string) {
  const match = /^(\d{4}-\d{2})/.exec(value.trim())
  return match ? match[1] : ""
}

export function printenPeriodMonths(entries: PrintenPeriodEntry[], orders: PrintenPeriodOrder[]) {
  const months = new Set<string>(PRINTEN_QUARTER_MONTHS)
  for (const entry of entries) {
    const month = printenMonthKey(entry.sort)
    if (month) months.add(month)
  }
  for (const order of orders) {
    const month = printenMonthKey(order.date)
    if (month) months.add(month)
  }
  return [...months].sort((left, right) => right.localeCompare(left))
}

export function printenMonthLabel(month: string) {
  const [year, index] = month.split("-").map(Number)
  if (!year || !index) return month
  const label = new Intl.DateTimeFormat("ru-RU", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, index - 1, 1)),
  )
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function inPeriod(month: string, period: string) {
  if (period === "all") return true
  if (period === PRINTEN_QUARTER) return (PRINTEN_QUARTER_MONTHS as readonly string[]).includes(month)
  return month === period
}

export function printenPeriodSummary(input: {
  period: string
  entries: PrintenPeriodEntry[]
  orders: PrintenPeriodOrder[]
  all: PrintenPeriodTotals
}): PrintenPeriodTotals {
  if (input.period === "all") return input.all
  const entries = input.entries.filter((entry) => inPeriod(printenMonthKey(entry.sort), input.period))
  const orders = input.orders.filter((order) => inPeriod(printenMonthKey(order.date), input.period))
  const purchases = roundMoney(
    entries.filter((entry) => entry.kind === "purchase").reduce((sum, entry) => sum + entry.amount, 0),
  )
  const expenses = roundMoney(
    entries.filter((entry) => entry.kind === "expense").reduce((sum, entry) => sum + entry.amount, 0),
  )
  const spent = roundMoney(purchases + expenses)
  const sales = amazonOrdersTotal(orders)
  return {
    purchases,
    expenses,
    spent,
    sales,
    netProfit: roundMoney(sales - spent),
  }
}
