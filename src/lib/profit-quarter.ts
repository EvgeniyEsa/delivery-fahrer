import { roundMoney } from "./invoice-math.ts"
import type { ProfitMonthSummary } from "./profit-month.ts"

export const PROFIT_QUARTER_2026_Q4 = ["2026-10", "2026-11", "2026-12"] as const

export type ProfitQuarterSummary = {
  quarter: "2026-Q4"
  months: ProfitMonthSummary[]
  goodsRevenue: number
  deliveryRevenue: number
  nachbestellungRevenue: number
  cogs: number | null
  grossProfit: number | null
  expenses: number
  taxPayable: number | null
  losses: number
  netProfit: number | null
  complete: boolean
}

function sumKnown(values: Array<number | null>) {
  if (values.some((value) => value == null)) return null
  return roundMoney(values.reduce<number>((sum, value) => sum + (value ?? 0), 0))
}

export function buildProfitQuarter(months: ProfitMonthSummary[]): ProfitQuarterSummary {
  const ordered = PROFIT_QUARTER_2026_Q4.map((month) => months.find((row) => row.month === month)).filter(
    (row): row is ProfitMonthSummary => Boolean(row),
  )
  const cogs = sumKnown(ordered.map((row) => row.cogs))
  const grossProfit = sumKnown(ordered.map((row) => row.grossProfit))
  const taxPayable = sumKnown(ordered.map((row) => row.taxPayable))
  const netProfit = sumKnown(ordered.map((row) => row.netProfit))
  return {
    quarter: "2026-Q4",
    months: ordered,
    goodsRevenue: roundMoney(ordered.reduce((sum, row) => sum + row.goodsRevenue, 0)),
    deliveryRevenue: roundMoney(ordered.reduce((sum, row) => sum + row.deliveryRevenue, 0)),
    nachbestellungRevenue: roundMoney(ordered.reduce((sum, row) => sum + row.nachbestellungRevenue, 0)),
    cogs,
    grossProfit,
    expenses: roundMoney(ordered.reduce((sum, row) => sum + row.expenses, 0)),
    taxPayable,
    losses: roundMoney(ordered.reduce((sum, row) => sum + row.losses, 0)),
    netProfit,
    complete: ordered.length === 3 && ordered.every((row) => row.complete) && netProfit != null,
  }
}
