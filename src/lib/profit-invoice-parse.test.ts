import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { parseHeidbuechelInvoiceText } from "./profit-invoice-parse.ts"

const SAMPLE = `Rechnungsnummer: 3050
01.12.2026
Verrechnete Lieferungen 24.11.2026 bis 30.11.2026
Brötchen437 0001 136,340,48 35 %
Weltmeisterbrötchen117 0035 64,650,85 35 %
Aprikosenfladen1 stzreusel1 0301 4,687,20 35 %
Aprikosenfladen1 0301 4,687,20 35 %
Obstschnitte gemischt4 0531 8,402,80 25 %
Rechnungsbetrag inkl. MwSt. 7%, € 31,96 Warenwert = € 456,52
Rechnungsbetrag € 488,48`

describe("Heidbüchel invoice parse", () => {
  it("reads number, date, Bruttopreis and keeps both fladen lines", () => {
    const parsed = parseHeidbuechelInvoiceText(SAMPLE)
    assert.equal(parsed?.invoice.invoiceNumber, "3050")
    assert.equal(parsed?.invoice.invoiceDate, "2026-12-01")
    assert.equal(parsed?.invoice.periodFrom, "2026-11-24")
    assert.equal(parsed?.lines.length, 5)
    assert.equal(parsed?.lines[0]?.sku, "H1")
    assert.equal(parsed?.lines[0]?.bruttopreis, 0.48)
    assert.equal(parsed?.lines[0]?.quantity, 437)
    assert.equal(parsed?.lines.filter((line) => line.article === "0301").length, 2)
    assert.equal(parsed?.lines.at(-1)?.discountPercent, 25)
  })

  it("rejects text without invoice lines", () => {
    assert.equal(parseHeidbuechelInvoiceText("Rechnungsnummer: 3050"), null)
  })
})
