import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { AMAZON_BOOK_PARTY, amazonFinanceBooks, financeReport, periodYear } from "./finance-report.ts"

describe("Amazon lines in the Finanzbericht books", () => {
  it("puts Amazon sales into Printen income and leaves Brötli empty when the goods are Printen", () => {
    const books = amazonFinanceBooks({
      receipts: [
        { date: "2026-11-30", category: "amazon_sale", gross: 107, seller: "Datumsbereich" },
        { date: "2026-11-01", category: "gebuehr", gross: 19, seller: "Amazon" },
        { date: "2025-11-01", category: "amazon_sale", gross: 50, seller: "Datumsbereich" },
      ],
      invoices: [
        {
          source: "amazon",
          periodTo: "2026-12-18",
          lines: [
            { name: "Aachener Printen", amount: 38 },
            { name: "Versand", amount: 8.8 },
          ],
        },
        {
          source: "subscription",
          periodTo: "2026-12-15",
          lines: [{ name: "Brötchen", amount: 20 }],
        },
      ],
    })
    assert.deepEqual(books.lieferung, [])
    assert.equal(books.printen.every((entry) => entry.kind === "sale" && entry.party === AMAZON_BOOK_PARTY), true)
    const yearRows = books.printen.filter((entry) => entry.sort.startsWith("2026-"))
    assert.equal(round(yearRows.reduce((sum, entry) => sum + entry.amount, 0)), 153.8)
    const existing = { kind: "expense" as const, sort: "2026-06-01", party: "DHL", amount: 119 }
    const report = financeReport([...yearRows, existing], periodYear(2026))
    assert.deepEqual(report.revenues.map((line) => [line.category, line.net]), [["Amazon", 143.74]])
    assert.deepEqual(report.expenses.map((line) => [line.category, line.net]), [["DHL", 100]])
  })

  it("sends a Brötchen Amazon invoice to Brötli and keeps Printen shipping with Printen goods", () => {
    const books = amazonFinanceBooks({
      receipts: [],
      invoices: [
        {
          source: "amazon",
          issuedOn: "2026-12-20",
          lines: [
            { name: "Brötchen", amount: 107 },
            { name: "Versand", amount: 10.7 },
          ],
        },
      ],
    })
    assert.equal(round(books.lieferung.reduce((sum, entry) => sum + entry.amount, 0)), 117.7)
    assert.deepEqual(books.printen, [])
    const report = financeReport(books.lieferung, periodYear(2026))
    assert.equal(report.revenueNet, 110)
    assert.equal(report.expenseNet, 0)
  })

  it("adds the Amazon lines in Finanzbericht without replacing the ledger expenses", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /amazonFinanceBooks/)
    assert.match(page, /\.\.\.broetli, \.\.\.amazonBooks\.lieferung/)
    assert.match(page, /\.\.\.printen, \.\.\.amazonBooks\.printen/)
  })
})

function round(value: number) {
  return Math.round(value * 100) / 100
}
