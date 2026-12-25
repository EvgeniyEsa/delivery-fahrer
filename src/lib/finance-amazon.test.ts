import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { financeAmazonResult, scopeFinanceAmazonResult } from "./finance-amazon.ts"

const orders = [
  { date: "2026-10-02T10:00:00Z", status: "Shipped", amount: "30.00", currency: "EUR" },
  { date: "2026-10-03T10:00:00Z", status: "Canceled", amount: "8.00", currency: "EUR" },
  { date: "2026-11-18T10:00:00Z", status: "Unshipped", amount: "12.50", currency: "EUR" },
  { date: "2026-11-19T10:00:00Z", status: "Pending", amount: null, currency: "EUR" },
  { date: "2025-12-31T10:00:00Z", status: "Shipped", amount: "99.00", currency: "EUR" },
]

const lines = [
  { date: "2026-10-05", signed: -20, column: "printen" as const, bank: "revolut" as const },
  { date: "2026-10-06", signed: 40, column: "printen" as const, bank: "revolut" as const },
  { date: "2026-11-02", signed: -15.5, column: "garten" as const, bank: "first" as const },
  { date: "2026-11-03", signed: -9, column: "garten" as const, bank: "first" as const, private: true },
  { date: "2026-11-04", signed: -7, column: "lieferung" as const, bank: "commerzbank" as const },
  { date: "2026-11-05", signed: 100, column: "garten" as const, bank: "first" as const },
  { date: "2026-11-06", signed: 40, column: "garten" as const, bank: "first" as const, private: true },
  { date: "2026-11-07", signed: 25, column: "garten" as const, bank: "first" as const, investment: true },
  { date: "2026-11-08", signed: 80, column: "lieferung" as const, bank: "commerzbank" as const },
  { date: "2026-11-09", signed: 15, column: "lieferung" as const, bank: "paypal" as const },
  { date: "2026-11-10", signed: 12, column: "lieferung" as const, bank: "commerzbank" as const, private: true },
  { date: "2026-11-11", signed: 9, column: "lieferung" as const, bank: "commerzbank" as const, investment: true },
  { date: "2025-11-04", signed: -100, column: "lieferung" as const, bank: "commerzbank" as const },
]

describe("Amazon income minus Finance expenses", () => {
  it("adds Brötli, Gartenarbeit and Amazon income and subtracts all three expense columns", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    assert.equal(result.income, 237.5)
    assert.equal(result.lieferungIncome, 95)
    assert.equal(result.gartenIncome, 100)
    assert.equal(result.orderCount, 2)
    assert.equal(result.expenses, 42.5)
    assert.equal(result.result, 195)
    assert.deepEqual(result.columns, { lieferung: 7, garten: 15.5, printen: 20 })
  })

  it("leaves canceled orders, other years, private inflows, investments and Printen bank inflows out of income", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    assert.equal(result.income, 237.5)
    assert.equal(result.expenses, 42.5)
    assert.equal(financeAmazonResult({ year: 2025, orders, lines }).income, 99)
    assert.equal(financeAmazonResult({ year: 2025, orders, lines }).expenses, 100)
    assert.equal(financeAmazonResult({ year: 2024, orders, lines }).result, 0)
  })

  it("shows each month as the three incomes minus that month of expenses", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    assert.deepEqual(result.months, [
      { month: "2026-10", income: 30, expenses: 20, result: 10 },
      { month: "2026-11", income: 207.5, expenses: 22.5, result: 185 },
    ])
  })

  it("puts the overall Amazon and Finance result on Finanzbericht", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const view = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    assert.match(page, /readSavedAmazonOrders/)
    assert.equal(page.includes("loadAmazonSpOrders"), false)
    assert.match(page, /financeAmazonResult/)
    assert.match(page, /FinanceAmazonLive/)
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(live, /refreshFinanceAmazonOrders/)
    assert.match(live, /useEffect/)
    assert.equal(live.includes("router.refresh"), false)
    assert.match(actions, /export async function refreshFinanceAmazonOrders/)
    assert.match(actions, /getOrders/)
    assert.equal(actions.slice(actions.indexOf("export async function refreshFinanceAmazonOrders"), actions.indexOf("export async function refreshFinanceAmazonOrders") + 800).includes("revalidatePath"), false)
    assert.match(page, /data-finance-amazon/)
    assert.match(view, /summary-zebra/)
    assert.match(view, /Evgeniys Einnahmen/)
    assert.match(view, /Заказы Amazon/)
    assert.match(view, /Расходы Finanzbericht/)
    assert.match(view, /Доход минус расход/)
    assert.match(view, /Brötli/)
    assert.match(view, /Gartenarbeit/)
    assert.match(view, /Brötli Printen/)
    const headerAt = page.indexOf("data-finance-header")
    const amazonAt = page.indexOf("data-finance-amazon")
    const columnsAt = page.indexOf("<FinanceColumns")
    assert.equal(amazonAt > headerAt, true)
    assert.equal(columnsAt > amazonAt, true)
  })

  it("keeps the combined total when all three columns are collapsed", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    const shown = scopeFinanceAmazonResult(result, null)
    assert.equal(shown.income, 237.5)
    assert.equal(shown.expenses, 42.5)
    assert.equal(shown.result, 195)
    assert.deepEqual(shown.columns, { lieferung: 7, garten: 15.5, printen: 20 })
    assert.deepEqual(shown.months, result.months)
  })

  it("shows only Printen income and expenses when Printen is expanded", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    const shown = scopeFinanceAmazonResult(result, "printen")
    assert.equal(shown.income, 42.5)
    assert.equal(shown.orderCount, 2)
    assert.equal(shown.expenses, 20)
    assert.equal(shown.result, 22.5)
    assert.deepEqual(shown.columns, { lieferung: 0, garten: 0, printen: 20 })
    assert.deepEqual(shown.months, [
      { month: "2026-10", income: 30, expenses: 20, result: 10 },
      { month: "2026-11", income: 12.5, expenses: 0, result: 12.5 },
    ])
  })

  it("shows only the opened Brötli or Gartenarbeit expenses and leaves Amazon income out", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    const broetli = scopeFinanceAmazonResult(result, "lieferung")
    assert.equal(broetli.income, 95)
    assert.equal(broetli.expenses, 7)
    assert.equal(broetli.result, 88)
    const garten = scopeFinanceAmazonResult(result, "garten")
    assert.equal(garten.income, 100)
    assert.equal(garten.orderCount, 0)
    assert.equal(garten.expenses, 15.5)
    assert.equal(garten.result, 84.5)
    assert.deepEqual(garten.months.find((month) => month.month === "2026-11"), {
      month: "2026-11",
      income: 100,
      expenses: 15.5,
      result: 84.5,
    })
    assert.equal(garten.months.some((month) => month.month === "2026-10"), false)
    assert.deepEqual(garten.months.map((month) => month.month), ["2026-11"])
  })

  it("keeps Amazon order months and Amazon notes out of opened Gartenarbeit", () => {
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const view = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    assert.match(live, /error=\{scope === "garten" \? "" : view\.error\}/)
    assert.match(live, /cacheNote=\{scope === "garten" \? "" : view\.cacheNote\}/)
    assert.match(view, /if \(scope === "garten"\) return "Gartenarbeit Einnahmen"/)
  })

  it("lets the income minus expense block follow the opened Finanzbericht column", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const columns = readFileSync(new URL("../components/finance-columns.tsx", import.meta.url), "utf8")
    const view = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    assert.match(page, /FinanceExpand/)
    assert.match(page, /FinanceAmazonLive/)
    assert.match(live, /scopeFinanceAmazonResult/)
    assert.match(live, /useFinanceExpand/)
    assert.match(columns, /export function FinanceExpand/)
    assert.match(columns, /export function useFinanceExpand/)
    assert.match(view, /scope/)
    assert.match(view, /Brötli Einnahmen/)
    assert.match(view, /Evgeniys Einnahmen/)
    assert.match(view, /incomeLabel\(scope\)/)
    assert.match(view, /if \(scope === "lieferung"\) return "Brötli Einnahmen"/)
    assert.match(view, /if \(scope === "garten"\) return "Gartenarbeit Einnahmen"/)
    assert.match(view, /scope === "garten"/)
    assert.match(view, /if \(scope == null\) return "Evgeniys Einnahmen"/)
    assert.match(view, /Evgeniys Einnahmen за \$\{periodLabel \?\? year\} минус расходы Finanzbericht за тот же период/)
    assert.match(view, /scope === "printen" \? `\$\{result\.orderCount\} заказов` : undefined/)
    const expandAt = page.indexOf("<FinanceExpand")
    const amazonAt = page.indexOf("data-finance-amazon")
    const columnsAt = page.indexOf("<FinanceColumns")
    assert.equal(expandAt > 0, true)
    assert.equal(amazonAt > expandAt, true)
    assert.equal(columnsAt > amazonAt, true)
  })
})
