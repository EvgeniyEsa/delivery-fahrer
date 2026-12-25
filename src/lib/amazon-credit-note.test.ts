import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { guessReceipt, receiptVat } from "./receipt-sort.ts"

const creditNote = [
  "STEUERGUTSCHRIFT",
  "Ausstellungsdatum der Gutschrift: 31/10/2026",
  "Gutschriftennummer: DE-CN-AEU-2026-743111",
  "Amazon EU S.à r.l., Niederlassung Deutschland",
  "Erstattung von Verkäufergebühren -EUR 1.20 19.00% -EUR 0.23 -EUR 1.43",
  "Gesamtsumme -EUR 1.20 -EUR 0.23 -EUR 1.43",
  "Ursprüngliche Rechnungsnummer",
  "DE-AEU-2026-2278004",
].join("\n")

describe("Amazon credit note amount", () => {
  it("reads the gross credit as -1.43 and keeps net and VAT negative at 19 percent", () => {
    const guess = guessReceipt(creditNote)
    assert.equal(guess.amount, -1.43)
    assert.equal(guess.category, "gebuehr")
    assert.equal(guess.seller, "Amazon")
    assert.equal(guess.date, "2026-10-31")
    assert.deepEqual(receiptVat(guess.amount ?? 0, "gebuehr"), { rate: 19, net: -1.2, vat: -0.23, counted: true })
  })

  it("keeps the DHL gross total and does not take the first Amazon net column", () => {
    assert.equal(guessReceipt("Deutsche Post AG\nGesamtsumme Netto 51,18 €\nGesamtsumme Brutto 60,90 €").amount, 60.9)
    assert.equal(
      guessReceipt("Amazon\nGebühren für Verkaufen bei Amazon EUR 39.00 19.00% EUR 7.41 EUR 46.41\nGesamtsumme EUR 39.00 EUR 7.41 EUR 46.41").amount,
      46.41,
    )
  })
})
