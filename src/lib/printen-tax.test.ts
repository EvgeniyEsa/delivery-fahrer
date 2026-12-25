import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { printenTaxMonths, printenTaxRate } from "./printen-tax.ts"

describe("Printen tax", () => {
  it("uses 7 percent for Amazon sales and Printen goods, 19 percent for shipping, and no VAT on a transfer", () => {
    assert.equal(printenTaxRate({ counterparty: "DHL", purpose: "Versand" }), 19)
    assert.equal(printenTaxRate({ counterparty: "Heidbüchel", purpose: "Printen" }), 7)
    assert.equal(printenTaxRate({ counterparty: "Amazon", purpose: "Gebühr" }), 19)
    assert.equal(printenTaxRate({ counterparty: "Übertrag", purpose: "eigen" }), 0)
    assert.equal(printenTaxRate({ counterparty: "DHL", purpose: "" }, "versand"), 19)
    assert.equal(printenTaxRate({ counterparty: "Bäckerei", purpose: "" }, "printen"), 7)
  })

  it("matches the December 2026 Printen tax figures", () => {
    const rows = printenTaxMonths({
      year: 2026,
      months: [{ month: "2026-12", income: 6538.55, expenses: 4778.98 }],
      lines: [
        { date: "2026-12-22", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-21", signed: -6.19, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-21", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-21", signed: -295.12, counterparty: "IPS", purpose: "Verpackung", column: "printen" },
        { date: "2026-12-20", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-19", signed: -911.47, counterparty: "Übertrag", purpose: "eigen", column: "printen" },
        { date: "2026-12-19", signed: -75.39, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-19", signed: -38.94, counterparty: "IPS", purpose: "Verpackung", column: "printen" },
        { date: "2026-12-19", signed: -26.93, counterparty: "IPS", purpose: "Verpackung", column: "printen" },
        { date: "2026-12-18", signed: -121.8, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-17", signed: -75.39, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-16", signed: -746.38, counterparty: "Heidbüchel", purpose: "Printen", column: "printen" },
        { date: "2026-12-16", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-15", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-15", signed: -6.19, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-14", signed: -6.19, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-14", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-14", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-13", signed: -22.18, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-12", signed: -7.69, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-12", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-11", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-10", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-09", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-08", signed: -6.19, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-08", signed: -6.19, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-07", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-07", signed: -81.47, counterparty: "Amazon", purpose: "Gebühr", column: "printen" },
        { date: "2026-12-05", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-04", signed: -9.46, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-03", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-02", signed: -6.77, counterparty: "Amazon", purpose: "Gebühr", column: "printen" },
        { date: "2026-12-02", signed: -165.41, counterparty: "IPS", purpose: "Verpackung", column: "printen" },
        { date: "2026-12-02", signed: -75.39, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-01", signed: -46.41, counterparty: "Lizenz", purpose: "Lizenz", column: "printen" },
        { date: "2026-12-01", signed: -901, counterparty: "Kockartz", purpose: "Printen", column: "printen" },
        { date: "2026-12-01", signed: -209.15, counterparty: "Heidbüchel", purpose: "Printen", column: "printen" },
        { date: "2026-12-01", signed: -10.49, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-01", signed: -60.9, counterparty: "DHL", purpose: "Versand", column: "printen" },
        { date: "2026-12-01", signed: -7.69, counterparty: "DHL", purpose: "Versand", column: "printen" },
      ],
    })
    assert.equal(rows.length, 1)
    assert.equal(rows[0]?.income, 6538.55)
    assert.equal(rows[0]?.expenses, 4778.98)
    assert.equal(rows[0]?.salesVat, 427.76)
    assert.equal(rows[0]?.expenseVat19, 321.05)
    assert.equal(rows[0]?.expenseVat7, 121.45)
    assert.equal(rows[0]?.tax, -14.74)
    assert.equal(rows[0]?.beforeTax, 1759.57)
    assert.equal(rows[0]?.afterTax, 1774.31)
  })

  it("keeps the Printen tax card off the other books and off the Amazon balance", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const card = readFileSync(new URL("../components/finance-printen-tax.tsx", import.meta.url), "utf8")
    const balance = readFileSync(new URL("../components/finance-amazon-balance.tsx", import.meta.url), "utf8")
    assert.match(page, /taxLines/)
    assert.match(live, /scope === "printen"/)
    assert.match(card, /bg-card/)
    assert.match(card, /ring-1 ring-foreground\/10/)
    assert.equal(card.includes("#232F3E"), false)
    assert.equal(card.includes("#FF9900"), false)
    assert.match(card, /summary-zebra/)
    assert.match(card, /text-green-600/)
    assert.match(card, /text-red-600/)
    assert.match(card, /Годовой итог/)
    assert.match(card, /Итог квартала/)
    assert.match(card, /НДС удержан Amazon с продаж \(7%\)/)
    assert.match(card, /НДС уплачен внутри расходов \(19%\)/)
    assert.match(card, /НДС уплачен внутри расходов \(7%\)/)
    assert.equal(card.includes("С продаж"), false)
    assert.equal(card.includes("в расходах 19%"), false)
    assert.match(balance, /#232F3E/)
    const result = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    assert.equal((result.match(/\{tax\}/g) || []).length, 1)
    assert.equal(result.indexOf("{tax}") > result.indexOf("{balance}"), true)
    assert.equal(result.indexOf("{tax}") > result.indexOf("Колонка"), true)
    assert.match(result, /scope === "lieferung"/)
    assert.match(card, /Заказы Amazon/)
    assert.match(card, /Расходы/)
    assert.match(card, /Налоги/)
    assert.match(card, /Итого/)
    assert.match(card, /после налога/)
    assert.equal(card.includes("6538.55"), false)
    assert.equal(card.includes("4778.98"), false)
    assert.equal(card.includes("1774.31"), false)
    assert.equal(balance.includes("FinancePrintenTax"), false)
    assert.equal(balance.includes("Налоги"), false)
  })
})
