import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { broetliTaxMonths, broetliTaxRate, combinedAfterTax, combinedTaxMonths } from "./combined-tax.ts"

const monthColumns = [
  { month: "2026-10", lieferung: 107, garten: 0, printen: 0, lieferungIncome: 107, gartenIncome: 119, amazonIncome: 107 },
  { month: "2026-11", lieferung: 0, garten: 119, printen: 119, lieferungIncome: 0, gartenIncome: 0, amazonIncome: 0 },
]

const months = [
  { month: "2026-10", income: 333, expenses: 107, result: 226 },
  { month: "2026-11", income: 0, expenses: 238, result: -238 },
]

const lines = [
  { date: "2026-10-05", signed: -107, counterparty: "Heidbüchel", purpose: "Brötchen", column: "lieferung" as const },
  { date: "2026-11-16", signed: -119, counterparty: "Garten", purpose: "Material", column: "garten" as const },
  { date: "2026-11-20", signed: -119, counterparty: "DHL", purpose: "Versand", column: "printen" as const },
  { date: "2026-10-08", signed: -50, counterparty: "Privat", purpose: "", column: "lieferung" as const, private: true },
]

describe("Combined tax", () => {
  it("taxes Brötli income and bakery purchases at 7 percent", () => {
    assert.equal(broetliTaxRate({ counterparty: "Heidbüchel", purpose: "Brötchen" }), 7)
    assert.equal(broetliTaxRate({ counterparty: "Bank", purpose: "Entgelt" }), 0)
    assert.equal(broetliTaxRate({ counterparty: "Aral", purpose: "Tankstelle" }), 19)
    assert.equal(broetliTaxRate({ counterparty: "Shop", purpose: "" }, "broetli"), 7)
    assert.equal(broetliTaxRate({ counterparty: "DHL", purpose: "" }, "versand"), 19)
    assert.equal(broetliTaxRate({ counterparty: "X Subscription Corp.", purpose: "" }, "software"), 0)
    assert.equal(broetliTaxRate({ counterparty: "X Subscription Corp.", purpose: "" }, "software", 19), 19)
    assert.equal(broetliTaxRate({ counterparty: "Heidbüchel", purpose: "Brötchen" }, "broetli", 0), 0)
    const rows = broetliTaxMonths({
      year: 2026,
      months: [{ month: "2026-10", income: 107, expenses: 107 }],
      lines,
    })
    assert.equal(rows[0]?.salesVat, 7)
    assert.equal(rows[0]?.expenseVat7, 7)
    assert.equal(rows[0]?.tax, 0)
    assert.equal(rows[0]?.afterTax, 0)
  })

  it("adds Brötli, Gartenarbeit and Printen tax for each month of the open period", () => {
    const rows = combinedTaxMonths({ year: 2026, months, monthColumns, lines })
    assert.deepEqual(rows.map((row) => row.month), ["2026-10", "2026-11"])
    assert.equal(rows[0]?.income, 333)
    assert.equal(rows[0]?.expenses, 107)
    assert.equal(rows[0]?.tax, 26)
    assert.equal(rows[0]?.beforeTax, 226)
    assert.equal(rows[0]?.afterTax, 200)
    assert.equal(rows[1]?.tax, -38)
    assert.equal(rows[1]?.beforeTax, -238)
    assert.equal(rows[1]?.afterTax, -200)
    assert.equal(combinedAfterTax(rows), 0)
  })

  it("shows the combined tax card on the main Finanzbericht page", () => {
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const card = readFileSync(new URL("../components/finance-combined-tax.tsx", import.meta.url), "utf8")
    const result = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    assert.match(live, /scope == null/)
    assert.match(live, /FinanceCombinedTax/)
    assert.match(live, /combinedTaxMonths/)
    assert.match(card, /Налог/)
    assert.match(card, /summary-zebra/)
    assert.match(card, /Evgeniys Einnahmen/)
    assert.match(card, /Расходы/)
    assert.match(card, /Налоги/)
    assert.match(card, /Итого/)
    assert.match(card, /после налога/)
    assert.equal(card.indexOf("Расходы") < card.indexOf("Налоги"), true)
    assert.equal(card.indexOf("Налоги") < card.indexOf("Итого"), true)
    assert.match(card, /Примерно/)
    assert.match(result, /scope === "lieferung"/)
    assert.match(result, /scope == null \|\| scope === "garten"/)
  })

  it("shows the Brötli tax column between expenses and the total", () => {
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const card = readFileSync(new URL("../components/finance-broetli-tax.tsx", import.meta.url), "utf8")
    const result = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    assert.match(live, /scope === "lieferung"/)
    assert.match(live, /FinanceBroetliTax/)
    assert.match(live, /broetliTaxMonths/)
    assert.match(card, /Brötli: налог/)
    assert.match(card, /summary-zebra/)
    assert.match(card, /Brötli Einnahmen/)
    assert.match(card, /Расходы/)
    assert.match(card, /Налоги/)
    assert.match(card, /Итого/)
    assert.match(card, /после налога/)
    assert.equal(card.indexOf("Расходы") < card.indexOf("Налоги"), true)
    assert.equal(card.indexOf("Налоги") < card.indexOf("Итого"), true)
    assert.match(card, /НДС с продаж Brötli \(7%\)/)
    assert.equal(result.includes("scope === \"lieferung\" && result.months.length"), false)
  })
})
