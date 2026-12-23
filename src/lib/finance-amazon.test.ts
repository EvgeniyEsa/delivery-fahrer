import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { financeAmazonResult } from "./finance-amazon.ts"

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
  { date: "2025-11-04", signed: -100, column: "lieferung" as const, bank: "commerzbank" as const },
]

describe("Amazon income minus Finance expenses", () => {
  it("takes Amazon orders as income and Finanzbericht outflows as expenses", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    assert.equal(result.income, 42.5)
    assert.equal(result.orderCount, 2)
    assert.equal(result.expenses, 42.5)
    assert.equal(result.result, 0)
    assert.deepEqual(result.columns, { lieferung: 7, garten: 15.5, printen: 20 })
  })

  it("leaves canceled orders, other years, inflows and private garden purchases out", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    assert.equal(result.income, 42.5)
    assert.equal(result.expenses, 42.5)
    assert.equal(financeAmazonResult({ year: 2025, orders, lines }).income, 99)
    assert.equal(financeAmazonResult({ year: 2025, orders, lines }).expenses, 100)
    assert.equal(financeAmazonResult({ year: 2024, orders, lines }).result, 0)
  })

  it("shows each month as Amazon income minus that month of expenses", () => {
    const result = financeAmazonResult({ year: 2026, orders, lines })
    assert.deepEqual(result.months, [
      { month: "2026-10", income: 30, expenses: 20, result: 10 },
      { month: "2026-11", income: 12.5, expenses: 22.5, result: -10 },
    ])
  })

  it("puts the overall Amazon and Finance result on Finanzbericht", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const view = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    assert.match(page, /loadAmazonSpOrders/)
    assert.match(page, /financeAmazonResult/)
    assert.match(page, /FinanceAmazonResult/)
    assert.match(page, /data-finance-amazon/)
    assert.match(view, /summary-zebra/)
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
})
