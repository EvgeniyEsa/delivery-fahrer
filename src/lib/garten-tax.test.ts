import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { gartenAfterTax, gartenTaxMonths, gartenTaxRate } from "./garten-tax.ts"

describe("Garten tax", () => {
  it("uses 19 percent for Gartenarbeit income and expenses, and no VAT on wages or bank fees", () => {
    assert.equal(gartenTaxRate({ counterparty: "Kunde", purpose: "Gartenarbeit" }), 19)
    assert.equal(gartenTaxRate({ counterparty: "OBI", purpose: "Pflanzen" }), 19)
    assert.equal(gartenTaxRate({ counterparty: "Bank", purpose: "Entgelt" }), 0)
    assert.equal(gartenTaxRate({ counterparty: "Lohn", purpose: "Gartenlohn" }), 0)
    assert.equal(gartenTaxRate({ counterparty: "Shop", purpose: "" }, "garten"), 19)
    assert.equal(gartenTaxRate({ counterparty: "Bäckerei", purpose: "" }, "broetli"), 7)
  })

  it("matches the fourth quarter 2026 Garten tax figures", () => {
    const rows = gartenTaxMonths({
      year: 2026,
      months: [
        { month: "2026-10", income: 3832.09, expenses: 0 },
        { month: "2026-11", income: 1903.71, expenses: 100 },
      ],
      lines: [
        { date: "2026-11-16", signed: -100, counterparty: "Garten", purpose: "Material", column: "garten" },
        { date: "2026-11-03", signed: -9, counterparty: "Privat", purpose: "", column: "garten", private: true },
        { date: "2026-10-05", signed: -20, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-09-30", signed: -50, counterparty: "Garten", purpose: "Material", column: "garten" },
      ],
    })
    assert.deepEqual(rows.map((row) => row.month), ["2026-10", "2026-11"])
    assert.equal(rows[0]?.salesVat, 611.85)
    assert.equal(rows[0]?.expenseVat19, 0)
    assert.equal(rows[0]?.tax, 611.85)
    assert.equal(rows[0]?.beforeTax, 3832.09)
    assert.equal(rows[0]?.afterTax, 3220.24)
    assert.equal(rows[1]?.salesVat, 303.95)
    assert.equal(rows[1]?.expenseVat19, 15.97)
    assert.equal(rows[1]?.tax, 287.98)
    assert.equal(rows[1]?.beforeTax, 1803.71)
    assert.equal(rows[1]?.afterTax, 1515.73)
    const income = Math.round(rows.reduce((sum, row) => sum + row.income, 0) * 100) / 100
    const expenses = Math.round(rows.reduce((sum, row) => sum + row.expenses, 0) * 100) / 100
    const tax = Math.round(rows.reduce((sum, row) => sum + row.tax, 0) * 100) / 100
    const afterTax = Math.round(rows.reduce((sum, row) => sum + row.afterTax, 0) * 100) / 100
    assert.equal(income, 5735.8)
    assert.equal(expenses, 100)
    assert.equal(tax, 899.83)
    assert.equal(afterTax, 4735.97)
    assert.equal(gartenAfterTax(rows), 4735.97)
    assert.equal(gartenAfterTax(rows.filter((row) => row.month === "2026-10")), 3220.24)
    assert.equal(gartenAfterTax([]), 0)
  })

  it("shows the Garten tax card only in opened Gartenarbeit", () => {
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const card = readFileSync(new URL("../components/finance-garten-tax.tsx", import.meta.url), "utf8")
    const result = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../components/finance-printen-tax.tsx", import.meta.url), "utf8")
    assert.match(live, /scope === "garten"/)
    assert.match(live, /FinanceGartenTax/)
    assert.match(live, /gartenAfterTax/)
    assert.match(live, /net=\{/)
    assert.match(result, /net \?\? result\.result/)
    assert.match(result, /scope == null \|\| scope === "garten"/)
    assert.match(card, /Gartenarbeit: налог/)
    assert.match(card, /summary-zebra/)
    assert.match(card, /bg-card/)
    assert.match(card, /Gartenarbeit Einnahmen/)
    assert.match(card, /Расходы/)
    assert.match(card, /Налоги/)
    assert.match(card, /Итого/)
    assert.match(card, /после налога/)
    assert.equal(card.indexOf("Расходы") < card.indexOf("Налоги"), true)
    assert.equal(card.indexOf("Налоги") < card.indexOf("Итого"), true)
    assert.match(card, /НДС с продаж Gartenarbeit \(19%\)/)
    assert.match(card, /НДС уплачен внутри расходов \(19%\)/)
    assert.match(card, /Годовой итог/)
    assert.match(card, /Итог квартала/)
    assert.equal(card.includes("#232F3E"), false)
    assert.equal(card.includes("6538.55"), false)
    assert.equal(printen.includes("FinanceGartenTax"), false)
    assert.match(result, /scope === "lieferung"/)
  })
})
