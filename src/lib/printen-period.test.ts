import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  PRINTEN_QUARTER,
  printenPeriodMonths,
  printenPeriodSummary,
} from "./printen-period.ts"

const entries = [
  { kind: "purchase" as const, sort: "2026-11-03", amount: 100 },
  { kind: "expense" as const, sort: "2026-11-27", amount: 40 },
  { kind: "purchase" as const, sort: "2026-10-15", amount: 20 },
  { kind: "expense" as const, sort: "2026-12-02", amount: 5 },
  { kind: "purchase" as const, sort: "2026-09-01", amount: 7 },
  { kind: "sale" as const, sort: "2026-11-04", amount: 999 },
]

const orders = [
  { date: "2026-11-18T10:00:00Z", status: "Shipped", amount: "30.00", currency: "EUR" },
  { date: "2026-11-19T10:00:00Z", status: "Canceled", amount: "8.00", currency: "EUR" },
  { date: "2026-10-02T10:00:00Z", status: "Shipped", amount: "12.50", currency: "EUR" },
  { date: "2026-12-01T10:00:00Z", status: "Pending", amount: null, currency: "EUR" },
  { date: "2026-09-20T10:00:00Z", status: "Shipped", amount: "4.00", currency: "EUR" },
]

const all = { purchases: 127, expenses: 45, spent: 172, sales: 46.5, netProfit: 745.41 }

describe("printen period", () => {
  it("keeps every total when the period is all", () => {
    assert.deepEqual(printenPeriodSummary({ period: "all", entries, orders, all }), all)
  })

  it("shows November purchases, expenses, costs, Amazon revenue, and profit", () => {
    assert.deepEqual(printenPeriodSummary({ period: "2026-11", entries, orders, all }), {
      purchases: 100,
      expenses: 40,
      spent: 140,
      sales: 30,
      netProfit: -110,
    })
  })

  it("adds October, November, and December when the three-month period is chosen", () => {
    assert.equal(PRINTEN_QUARTER, "2026-q4")
    assert.deepEqual(printenPeriodSummary({ period: PRINTEN_QUARTER, entries, orders, all }), {
      purchases: 120,
      expenses: 45,
      spent: 165,
      sales: 42.5,
      netProfit: -122.5,
    })
  })

  it("lists months newest first and always offers October, November, and December", () => {
    assert.deepEqual(printenPeriodMonths(entries, orders).slice(0, 4), ["2026-12", "2026-11", "2026-10", "2026-09"])
  })

  it("subtracts November Amazon ads from that month remainder", () => {
    const withAds = [...entries, { kind: "expense" as const, sort: "2026-11-02", amount: 136.58 }]
    assert.deepEqual(printenPeriodSummary({ period: "2026-11", entries: withAds, orders, all }), {
      purchases: 100,
      expenses: 176.58,
      spent: 276.58,
      sales: 30,
      netProfit: -246.58,
    })
  })

  it("puts the period choice above the Printen totals", () => {
    const board = readFileSync(new URL("../components/printen-ledger-board.tsx", import.meta.url), "utf8")
    const choice = readFileSync(new URL("../components/printen-period-choice.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../app/printen/page.tsx", import.meta.url), "utf8")
    assert.match(board, /PrintenPeriodChoice/)
    assert.match(board, /printenPeriodSummary/)
    assert.match(choice, /Все/)
    assert.match(choice, /Октябрь–декабрь/)
    assert.match(printen, /amazonOrders=/)
  })
})
