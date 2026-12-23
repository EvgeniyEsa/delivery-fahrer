import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { GARTEN_DATEV } from "./garten-datev.ts"
import { combinedFinance, FINANCE_LABELS, FINANCE_YEAR_COOKIE, FINANCE_YEARS, financeReport, financeYearCookie, periodYear, rememberedFinanceYear, selectedFinanceYear, type FinanceEntry } from "./finance-report.ts"

const year = periodYear(2025)

function entry(partial: Partial<FinanceEntry> & Pick<FinanceEntry, "kind" | "sort" | "amount">): FinanceEntry {
  return { party: "", ...partial }
}

describe("ELSTER figures", () => {
  it("turns gross receipts into net revenue, expense categories, VAT and profit", () => {
    const report = financeReport(
      [
        entry({ kind: "sale", sort: "2025-03-01", party: "Laden", amount: 107 }),
        entry({ kind: "sale", sort: "2025-03-02", party: "Laden", amount: 10.7 }),
        entry({ kind: "purchase", sort: "2025-03-03", party: "Moss", amount: 53.5 }),
        entry({ kind: "purchase", sort: "2025-04-01", party: "Moss", amount: 53.5 }),
        entry({ kind: "expense", sort: "2025-05-01", party: "DHL", amount: 119 }),
        entry({ kind: "expense", sort: "2025-05-02", party: "", amount: 11.9 }),
        entry({ kind: "count", sort: "2025-05-02", party: "Lager", amount: 999 }),
        entry({ kind: "sale", sort: "2024-12-31", party: "Laden", amount: 214 }),
        entry({ kind: "expense", sort: "2026-01-01", party: "DHL", amount: 119 }),
      ],
      year,
    )
    assert.equal(report.revenue7, 110)
    assert.equal(report.revenueVat7, 7.7)
    assert.equal(report.revenue19, 0)
    assert.deepEqual(
      report.expenses.map((line) => [line.category, line.net, line.vat]),
      [
        ["DHL", 100, 19],
        ["Wareneinkauf Moss", 100, 7],
        ["Sonstige", 10, 1.9],
      ],
    )
    assert.equal(report.expenseNet, 210)
    assert.equal(report.inputVat, 27.9)
    assert.equal(report.profit, -100)
    assert.equal(report.vatPayable, 0)
    assert.equal(report.vatSurplus, 20.2)
  })

  it("keeps the first and last day and drops a broken date", () => {
    const report = financeReport(
      [
        entry({ kind: "sale", sort: "2025-01-01", party: "Kasse", amount: 107 }),
        entry({ kind: "expense", sort: "2025-12-31", party: "DHL", amount: 119 }),
        entry({ kind: "sale", sort: "01.06.2025", party: "Kasse", amount: 107 }),
      ],
      year,
    )
    assert.equal(report.revenue7, 100)
    assert.equal(report.expenseNet, 100)
    assert.equal(report.profit, 0)
    assert.equal(report.vatPayable, 0)
  })

  it("shows the VAT to pay when the sales tax is higher than the input tax", () => {
    const report = financeReport(
      [
        entry({ kind: "sale", sort: "2025-06-01", party: "Laden", amount: 1070 }),
        entry({ kind: "expense", sort: "2025-06-02", party: "DHL", amount: 119 }),
      ],
      year,
    )
    assert.equal(report.revenue7, 1000)
    assert.equal(report.revenueVat7, 70)
    assert.equal(report.revenue19, 0)
    assert.equal(report.inputVat, 19)
    assert.equal(report.vatPayable, 51)
    assert.equal(report.vatSurplus, 0)
    assert.equal(report.profit, 900)
  })

  it("keeps Lieferung sales and bakery purchases at 7 percent in the EÜR", () => {
    const report = financeReport(
      [
        entry({ kind: "sale", sort: "2025-06-01", party: "Brötli", amount: 107 }),
        entry({ kind: "purchase", sort: "2025-06-02", party: "Heidbüchel", amount: 53.5 }),
      ],
      year,
    )
    assert.equal(report.revenue7, 100)
    assert.equal(report.revenueVat7, 7)
    assert.equal(report.revenue19, 0)
    assert.equal(report.revenueVat19, 0)
    assert.deepEqual(
      report.expenses.map((line) => [line.category, line.net, line.vat]),
      [["Wareneinkauf Heidbüchel", 50, 3.5]],
    )
    assert.equal(report.inputVat, 3.5)
  })

  it("keeps Printen purchases at 7 percent in the EÜR", () => {
    const report = financeReport(
      [entry({ kind: "purchase", sort: "2025-06-02", party: "Kockartz", amount: 107 })],
      year,
    )
    assert.deepEqual(
      report.expenses.map((line) => [line.category, line.net, line.vat]),
      [["Wareneinkauf Kockartz", 100, 7]],
    )
    assert.equal(report.inputVat, 7)
    assert.equal(report.revenueVat19, 0)
  })

  it("taxes only the sum of Brötli and Printen", () => {
    const broetli = financeReport(
      [entry({ kind: "sale", sort: "2025-06-01", party: "Brötli", amount: 1070 })],
      year,
    )
    const printen = financeReport(
      [entry({ kind: "purchase", sort: "2025-06-02", party: "Kockartz", amount: 1070 })],
      year,
    )
    const total = combinedFinance([broetli, printen])
    assert.equal(broetli.vatPayable, 70)
    assert.equal(printen.vatSurplus, 70)
    assert.equal(total.revenue7, 1000)
    assert.equal(total.expenseNet, 1000)
    assert.equal(total.profit, 0)
    assert.equal(total.vatPayable, 0)
    assert.equal(total.vatSurplus, 0)
    assert.equal(total.expenses[0]?.category, "Wareneinkauf Kockartz")
  })

  it("names expense categories in German and keeps Brötli and Printen", () => {
    const report = financeReport(
      [
        entry({ kind: "expense", sort: "2025-05-01", party: "Комиссия Amazon", amount: 119 }),
        entry({ kind: "expense", sort: "2025-05-02", party: "Реклама Amazon", amount: 119 }),
        entry({ kind: "expense", sort: "2025-05-03", party: "Лицензия", amount: 11.9 }),
        entry({ kind: "expense", sort: "2025-05-04", party: "Прочее", amount: 11.9 }),
        entry({ kind: "expense", sort: "2025-05-05", party: "", amount: 11.9 }),
      ],
      year,
    )
    assert.deepEqual(
      report.expenses.map((line) => line.category),
      ["Amazon-Gebühren", "Amazon-Werbung", "Sonstige", "Lizenz"],
    )
    assert.equal(report.expenses.find((line) => line.category === "Sonstige")?.net, 20)
    for (const label of Object.values(FINANCE_LABELS)) {
      assert.equal(/[А-Яа-яЁё]/.test(label), false, label)
    }
    assert.equal(FINANCE_LABELS.broetli, "Brötli")
    assert.equal(FINANCE_LABELS.printen, "Printen")
    assert.equal(FINANCE_LABELS.amount, "Betrag (€)")
  })

  it("opens 2026 and keeps only that year's document dates", () => {
    assert.deepEqual(FINANCE_YEARS, [2023, 2024, 2025, 2026])
    assert.equal(selectedFinanceYear(undefined), 2026)
    assert.equal(selectedFinanceYear(""), 2026)
    assert.equal(selectedFinanceYear("2023"), 2023)
    assert.equal(selectedFinanceYear("2026"), 2026)
    assert.equal(selectedFinanceYear("2022"), 2026)
    assert.equal(selectedFinanceYear("2027"), 2026)
    assert.equal(rememberedFinanceYear(undefined, undefined), 2026)
    assert.equal(rememberedFinanceYear("", ""), 2026)
    assert.equal(rememberedFinanceYear(undefined, "2026"), 2026)
    assert.equal(rememberedFinanceYear("2024", "2026"), 2024)
    assert.equal(rememberedFinanceYear("2027", "2023"), 2023)
    assert.equal(rememberedFinanceYear(undefined, "1999"), 2026)
    assert.equal(rememberedFinanceYear(undefined, "2025"), 2025)
    assert.match(financeYearCookie(2026), new RegExp(`${FINANCE_YEAR_COOKIE}=2026`))
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const picker = readFileSync(new URL("../components/finance-year.tsx", import.meta.url), "utf8")
    assert.match(page, /rememberedFinanceYear/)
    assert.match(page, /FINANCE_YEAR_COOKIE/)
    assert.match(picker, /financeYearCookie/)
    assert.match(picker, /document\.cookie/)
    const report = financeReport(
      [
        entry({ kind: "sale", sort: "2025-01-01", party: "Brötli", amount: 107 }),
        entry({ kind: "sale", sort: "2025-12-31", party: "Brötli", amount: 10.7 }),
        entry({ kind: "sale", sort: "2024-12-31", party: "Brötli", amount: 214 }),
        entry({ kind: "sale", sort: "2026-01-01", party: "Brötli", amount: 321 }),
        entry({ kind: "sale", sort: "01.06.2025", party: "Brötli", amount: 50 }),
      ],
      periodYear(selectedFinanceYear(undefined)),
    )
    assert.equal(report.revenue7, 300)
    assert.equal(financeReport(
      [entry({ kind: "expense", sort: "2026-03-01", party: "DHL", amount: 119 })],
      periodYear(selectedFinanceYear("2026")),
    ).expenseNet, 100)
  })

  it("keeps a zero Amazon quantity out of income and taxes the three directions together", () => {
    const ignored = financeReport(
      [entry({ kind: "sale", sort: "2026-06-01", party: "Amazon", amount: 0, quantity: 4, unitPrice: 20 })],
      periodYear(2026),
    )
    assert.equal(ignored.revenueNet, 0)
    const broetli = financeReport(
      [entry({ kind: "sale", sort: "2026-06-01", party: "Brötli", amount: 1070 })],
      periodYear(2026),
    )
    const garten = financeReport(GARTEN_DATEV, periodYear(2026))
    const total = combinedFinance([broetli, ignored, garten])
    assert.equal(garten.revenueNet, 0)
    assert.equal(garten.expenseNet, 16193.81)
    assert.equal(garten.inputVat, 0)
    assert.equal(garten.expenses.map((line) => line.category).join(","), "Löhne Gartenflüsterer,Gartenlohn")
    assert.equal(financeReport(GARTEN_DATEV, periodYear(2025)).expenseNet, 5591.59)
    assert.equal(financeReport(GARTEN_DATEV, periodYear(2024)).expenseNet, 0)
    assert.equal(total.revenueNet, 1000)
    assert.equal(total.profit, round(1000 - 16193.81))
    assert.equal(total.vatPayable, 70)
  })
})

function round(value: number) {
  return Math.round(value * 100) / 100
}