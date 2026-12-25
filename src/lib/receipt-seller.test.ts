import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { auszugSellerMatches } from "./finance-auszug.ts"
import { guessReceipt } from "./receipt-sort.ts"
import { normalizeReceiptSeller } from "./receipt-seller.ts"

describe("receipt seller name", () => {
  it("reads the OCR smear ЕЕДБ as Heidbüchel", () => {
    assert.equal(normalizeReceiptSeller("ЕЕДБ"), "Heidbüchel")
    assert.equal(guessReceipt("ЕЕДБ\nRechnungsbetrag € 746,38\n16.12.2026").seller, "Heidbüchel")
  })

  it("keeps the known bakery and packing names", () => {
    assert.equal(normalizeReceiptSeller("Karl-Heinz Heidbüchel"), "Heidbüchel")
    assert.equal(normalizeReceiptSeller("Bäckerei Kockartz"), "Kockartz")
    assert.equal(normalizeReceiptSeller("Bäckerei Moss GmbH"), "Moss")
    assert.equal(normalizeReceiptSeller("Scherpel"), "Scherpel")
    assert.equal(normalizeReceiptSeller("IPS Karton.eu"), "Karton.eu")
    assert.equal(normalizeReceiptSeller("Aral"), "Aral")
    assert.equal(normalizeReceiptSeller("o2"), "Telefonica")
    assert.equal(normalizeReceiptSeller("O2"), "Telefonica")
    assert.equal(normalizeReceiptSeller("Telekom"), "Telekom")
    assert.equal(normalizeReceiptSeller("Vodafone"), "Vodafone")
  })

  it("still matches the Revolut line Karl-Heinz Heidbüchel after the OCR smear", () => {
    const line = { counterparty: "To Karl-Heinz Heidbuechel", purpose: "Rechnungsnummer: 3040" }
    assert.equal(auszugSellerMatches(line, "Heidbüchel"), true)
    assert.equal(auszugSellerMatches(line, "ЕЕДБ"), true)
    assert.equal(auszugSellerMatches({ counterparty: "AliExpress", purpose: "" }, "ЕЕДБ"), false)
    assert.equal(auszugSellerMatches({ counterparty: "AliExpress", purpose: "" }, "Heidbüchel"), false)
  })
})
