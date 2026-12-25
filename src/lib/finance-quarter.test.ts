import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { financeAmazonResult, scopeFinanceAmazonResult } from "./finance-amazon.ts"
import { bankBreakdown, gartenTaxLines } from "./finance-bank.ts"
import { financeReport, periodYear } from "./finance-report.ts"
import {
  FINANCE_QUARTER_COOKIE,
  financeDateInPeriod,
  financeQuarterCookie,
  periodFinance,
  rememberedFinanceQuarter,
  selectedFinanceQuarter,
} from "./finance-quarter.ts"

const orders = [
  { date: "2026-02-10T10:00:00Z", status: "Shipped", amount: "11.00", currency: "EUR" },
  { date: "2026-05-10T10:00:00Z", status: "Shipped", amount: "22.00", currency: "EUR" },
  { date: "2026-08-10T10:00:00Z", status: "Shipped", amount: "33.00", currency: "EUR" },
  { date: "2026-11-10T10:00:00Z", status: "Shipped", amount: "44.00", currency: "EUR" },
]

const lines = [
  { date: "2026-02-11", signed: 100, column: "lieferung" as const, bank: "commerzbank" as const },
  { date: "2026-02-12", signed: -10, column: "lieferung" as const, bank: "commerzbank" as const },
  { date: "2026-05-11", signed: 200, column: "garten" as const, bank: "first" as const },
  { date: "2026-05-12", signed: -20, column: "garten" as const, bank: "first" as const },
  { date: "2026-08-11", signed: -30, column: "printen" as const, bank: "revolut" as const },
  { date: "2026-11-11", signed: 300, column: "garten" as const, bank: "first" as const },
  { date: "2026-11-12", signed: -40, column: "printen" as const, bank: "revolut" as const },
  { date: "2026-11-13", signed: -5, column: "garten" as const, bank: "first" as const, private: true },
]

describe("Finanzbericht quarters", () => {
  it("keeps the four quarter ranges and remembers the chosen quarter", () => {
    assert.deepEqual(periodFinance(2026, 0), periodYear(2026))
    assert.deepEqual(periodFinance(2026, 1), { from: "2026-01-01", to: "2026-03-31" })
    assert.deepEqual(periodFinance(2026, 2), { from: "2026-04-01", to: "2026-06-30" })
    assert.deepEqual(periodFinance(2026, 3), { from: "2026-07-01", to: "2026-09-30" })
    assert.deepEqual(periodFinance(2026, 4), { from: "2026-10-01", to: "2026-12-31" })
    assert.equal(selectedFinanceQuarter(undefined), 0)
    assert.equal(selectedFinanceQuarter("3"), 3)
    assert.equal(selectedFinanceQuarter("5"), 0)
    assert.equal(rememberedFinanceQuarter(undefined, "2"), 2)
    assert.equal(rememberedFinanceQuarter("4", "2"), 4)
    assert.equal(rememberedFinanceQuarter("0", "2"), 0)
    assert.match(financeQuarterCookie(4), new RegExp(`${FINANCE_QUARTER_COOKIE}=4`))
    assert.equal(financeDateInPeriod("2026-03-31", periodFinance(2026, 1)), true)
    assert.equal(financeDateInPeriod("2026-04-01", periodFinance(2026, 1)), false)
    assert.equal(financeDateInPeriod("2026-11-10T10:00:00Z", periodFinance(2026, 4)), true)
  })

  it("counts income, expenses and the total only inside the chosen quarter", () => {
    const year = financeAmazonResult({ year: 2026, orders, lines })
    assert.equal(year.income, 710)
    assert.equal(year.expenses, 100)
    const first = financeAmazonResult({ year: 2026, quarter: 1, orders, lines })
    assert.equal(first.income, 111)
    assert.equal(first.lieferungIncome, 100)
    assert.equal(first.amazonIncome, 11)
    assert.equal(first.expenses, 10)
    assert.equal(first.result, 101)
    assert.deepEqual(first.months.map((month) => month.month), ["2026-02"])
    const second = financeAmazonResult({ year: 2026, quarter: 2, orders, lines })
    assert.equal(second.income, 222)
    assert.equal(second.gartenIncome, 200)
    assert.equal(second.expenses, 20)
    const fourth = financeAmazonResult({ year: 2026, quarter: 4, orders, lines })
    assert.equal(fourth.income, 344)
    assert.equal(fourth.expenses, 40)
    assert.equal(scopeFinanceAmazonResult(fourth, "garten").income, 300)
    assert.equal(scopeFinanceAmazonResult(fourth, "printen").income, 44)
    assert.equal(scopeFinanceAmazonResult(fourth, "lieferung").expenses, 0)
  })

  it("keeps bank income, Garten tax lines and EÜR inside the same quarter", () => {
    const period = periodFinance(2026, 2)
    const split = bankBreakdown(lines, 2026, period)
    assert.equal(split.find((row) => row.bank === "first")?.inflow, 200)
    assert.equal(split.find((row) => row.bank === "first")?.outflow, 20)
    assert.equal(split.find((row) => row.bank === "commerzbank")?.inflow, 0)
    assert.deepEqual(
      gartenTaxLines(lines, 2026, period).map((line) => line.signed),
      [200, -20],
    )
    const books = financeReport(
      [
        { kind: "sale", sort: "2026-02-01", party: "Brötli", amount: 107 },
        { kind: "sale", sort: "2026-05-01", party: "Brötli", amount: 214 },
        { kind: "expense", sort: "2026-05-02", party: "Gartenlohn", amount: 50 },
      ],
      period,
    )
    assert.equal(books.revenue7, 200)
    assert.equal(books.expenseNet, 50)
  })

  it("puts quarter buttons on Finanzbericht and keeps the quarter when Amazon orders refresh", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const picker = readFileSync(new URL("../components/finance-year.tsx", import.meta.url), "utf8")
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(page, /periodFinance/)
    assert.match(page, /rememberedFinanceQuarter/)
    assert.match(page, /FinanceQuarterNav/)
    assert.match(picker, /Квартал/)
    assert.match(picker, /\{item\} кв\./)
    assert.match(picker, /Год/)
    assert.match(live, /refreshFinanceAmazonOrders\(year, quarter\)/)
    assert.match(actions, /refreshFinanceAmazonOrders\(year: number, quarter/)
    assert.match(inbox, /financeDateInPeriod/)
    assert.match(receipts, /financeDateInPeriod/)
  })
})
