import { periodYear, type FinancePeriod } from "./finance-report.ts"

export const FINANCE_QUARTERS = [1, 2, 3, 4] as const
export const FINANCE_QUARTER_COOKIE = "finance-quarter"

export type FinanceQuarter = 0 | 1 | 2 | 3 | 4

const QUARTER_BOUNDS: Record<1 | 2 | 3 | 4, { from: string; to: string }> = {
  1: { from: "01-01", to: "03-31" },
  2: { from: "04-01", to: "06-30" },
  3: { from: "07-01", to: "09-30" },
  4: { from: "10-01", to: "12-31" },
}

export function periodFinance(year: number, quarter: FinanceQuarter): FinancePeriod {
  if (quarter === 0) return periodYear(year)
  const bounds = QUARTER_BOUNDS[quarter]
  return { from: `${year}-${bounds.from}`, to: `${year}-${bounds.to}` }
}

export function selectedFinanceQuarter(value: string | undefined): FinanceQuarter {
  const quarter = Number(value)
  return quarter === 1 || quarter === 2 || quarter === 3 || quarter === 4 ? quarter : 0
}

export function rememberedFinanceQuarter(value: string | undefined, stored: string | undefined): FinanceQuarter {
  if (value === "0" || value === "1" || value === "2" || value === "3" || value === "4") return selectedFinanceQuarter(value)
  if (value != null && value !== "") return 0
  return selectedFinanceQuarter(stored)
}

export function financeQuarterCookie(quarter: FinanceQuarter) {
  return `${FINANCE_QUARTER_COOKIE}=${quarter}; Path=/; Max-Age=31536000; SameSite=Lax`
}

export function financeDateInPeriod(date: string, period: FinancePeriod) {
  const day = date.slice(0, 10)
  return day >= period.from && day <= period.to
}

export function financePeriodLabel(year: number, quarter: FinanceQuarter) {
  return quarter === 0 ? String(year) : `${quarter} кв. ${year}`
}
