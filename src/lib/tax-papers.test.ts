import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { TAX_MONTHS, TAX_NOTICES, papersHint, taxPicture } from "./tax-papers.ts"

describe("tax papers from the seven PDFs", () => {
  it("puts each Auswertung into the months of its quarter", () => {
    const picture2025 = taxPicture(2025)
    assert.deepEqual(picture2025.months.map((item) => item.month), ["2025-10", "2025-11", "2025-12"])
    assert.equal(new Set(picture2025.months.map((item) => item.source)).size, 1)
    assert.equal(picture2025.months[0]?.source, "Auswertung 4Q2025")

    const picture2026 = taxPicture(2026)
    assert.deepEqual(
      picture2026.months.map((item) => `${item.month} ${item.source}`),
      [
        "2026-01 Auswertung 1Q2026",
        "2026-02 Auswertung 1Q2026",
        "2026-03 Auswertung 1Q2026",
        "2026-04 Auswertung 2Q2026",
        "2026-05 Auswertung 2Q2026",
        "2026-06 Auswertung 2Q2026",
        "2026-07 Auswertung 3Q2026",
        "2026-08 Auswertung 3Q2026",
        "2026-09 Auswertung 3Q2026",
      ],
    )
    assert.equal(taxPicture(2024).months.length, 0)
    assert.equal(taxPicture(2023).months.length, 0)
  })

  it("keeps the December and March results from the BWA", () => {
    const december = TAX_MONTHS.find((item) => item.month === "2025-12")
    const march = TAX_MONTHS.find((item) => item.month === "2026-03")
    assert.equal(december?.lines.find((line) => line.label === "Umsatzerlöse")?.amount, 5413.82)
    assert.equal(december?.lines.find((line) => line.label === "Vorläufiges Ergebnis")?.amount, 498.79)
    assert.equal(march?.lines.find((line) => line.label === "Summe der Erlöse")?.amount, 4865.16)
    assert.equal(march?.lines.find((line) => line.label === "Vorläufiges Ergebnis")?.amount, 2323.53)
    assert.equal(TAX_MONTHS.find((item) => item.month === "2026-07")?.form, "Einnahmen-Ausgaben-BWA")
  })

  it("files the three Finanzamt papers on their dates and on tax year 2024", () => {
    const year2024 = taxPicture(2024).notices
    const year2026 = taxPicture(2026).notices
    assert.equal(year2024.length, 3)
    assert.equal(year2026.length, 3)
    assert.deepEqual(year2026.map((item) => item.documentDate), ["2026-08-31", "2026-09-02", "2026-09-02"])
    assert.ok(year2024.every((item) => item.taxYear === 2024))
    const vat = TAX_NOTICES.find((item) => item.type === "Mitteilung Umsatzsteuer")
    const trade = TAX_NOTICES.find((item) => item.type === "Bescheid Gewerbesteuermessbetrag")
    const loss = TAX_NOTICES.find((item) => item.type === "Bescheid Gewerbeverlust")
    assert.equal(vat?.amountEuro, -2227.52)
    assert.equal(vat?.month, "2026-08")
    assert.match(vat?.note ?? "", /100 €/)
    assert.match(vat?.note ?? "", /462,84/)
    assert.equal(trade?.amountEuro, 0)
    assert.match(trade?.note ?? "", /28\.455/)
    assert.match(trade?.status ?? "", /100 €/)
    assert.equal(loss?.amountEuro, 39854)
    assert.match(loss?.note ?? "", /11\.399/)
    assert.equal(loss?.status, "festgestellt zum 31.12.2024")
    assert.match(papersHint(2024, 0, year2024.length), /3 Bescheide/)
    assert.match(papersHint(2026, 9, 3), /9 Monate/)
    assert.match(papersHint(2025, 3, 0), /2024 und 2026/)
  })

  it("does not store the tax number, the economic id or a phone", () => {
    const stored = readFileSync(new URL("./tax-papers.ts", import.meta.url), "utf8")
    for (const token of ["Steuernummer", "W-IdNr", "Telefon", "IBAN", "20032", "201/5700", "DE329"]) {
      assert.equal(stored.includes(token), false, token)
    }
  })
})
