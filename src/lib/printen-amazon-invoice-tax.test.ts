import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { financeReport, periodYear } from "./finance-report.ts"
import { printenTaxLinesFromAmazonInvoices, printenTaxMonths } from "./printen-tax.ts"

describe("Amazon invoice VAT without a bank line", () => {
  it("keeps the October Amazon fee invoice in Printen tax when Revolut has no 405.81 payment", () => {
    const lines = printenTaxLinesFromAmazonInvoices(
      [{ date: "2026-10-19", signed: 173.31, counterparty: "Amazon Payments", purpose: "Auszahlung", column: "printen" }],
      [{ date: "2026-10-31", category: "gebuehr", gross: 405.81, rate: 19 }],
    )
    const rows = printenTaxMonths({
      year: 2026,
      months: [{ month: "2026-10", income: 0, expenses: 405.81 }],
      lines,
    })
    assert.equal(rows[0]?.expenseVat19, 64.79)
    assert.equal(lines.some((line) => line.signed === -405.81 && line.column === "printen"), true)
  })

  it("does not count the same Amazon fee twice when the Auszug already has that amount", () => {
    const lines = printenTaxLinesFromAmazonInvoices(
      [{ date: "2026-09-30", signed: -46.41, counterparty: "Amazon", purpose: "Händler", column: "printen" }],
      [{ date: "2026-09-30", category: "gebuehr", gross: 46.41, rate: 19 }],
    )
    assert.equal(lines.filter((line) => Math.abs(line.signed) === 46.41).length, 1)
  })

  it("takes 64.79 Vorsteuer from the Printen book expense of 405.81", () => {
    const report = financeReport(
      [{ kind: "expense", sort: "2026-10-31", party: "Комиссия Amazon", amount: 405.81 }],
      periodYear(2026),
    )
    assert.equal(report.inputVat, 64.79)
    assert.equal(report.expenseNet, 341.02)
  })

  it("adds Amazon invoices to the Printen tax lines and does not write a Revolut payment", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(page, /printenTaxLinesFromAmazonInvoices/)
    assert.equal(actions.includes("405.81"), false)
    assert.equal(page.includes("printen-2026-10-31-amazon-fee"), false)
  })
})
