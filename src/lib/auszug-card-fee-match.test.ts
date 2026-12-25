import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugAmountMatches } from "./auszug-receipt-link.ts"
import { auszugReceiptFitsLine, auszugSellerMatches, matchAuszug, type AuszugLine, type AuszugReceipt } from "./finance-auszug.ts"

const december: AuszugLine = {
  id: "garten-2026-12-01-17",
  date: "2026-12-01",
  amount: 117.64,
  signed: -117.64,
  direction: "out",
  counterparty: "ABRECHNUNG KARTE",
  purpose: "GROK XAI//PALO ALTO/US 28-11-2026 Entgelt 2,14 EUR",
  bank: "first",
  column: "garten",
  softwareExpense: true,
}

const receipt: AuszugReceipt = {
  id: "x-ultra",
  date: "2026-11-28",
  dateRecognized: true,
  gross: 115.5,
  seller: "X Subscription Corp.",
  fileName: "invoice-55BFD9FC85.pdf",
}

describe("GROK card fee receipt match", () => {
  it("lets the 115.50 software receipt fit the 117.64 booking because 2.14 is the card fee", () => {
    assert.equal(auszugAmountMatches(117.64, 115.5), false)
    assert.equal(auszugReceiptFitsLine(december, 115.5), true)
    assert.equal(auszugReceiptFitsLine(december, 117.64), true)
    assert.equal(auszugReceiptFitsLine(december, 82.27), false)
    assert.equal(auszugSellerMatches(december, "X Subscription Corp."), true)
  })

  it("matches the Ultra receipt to the December GROK line and leaves a plain amount mismatch open", () => {
    const matched = matchAuszug([december], [receipt])
    assert.equal(matched.lines[0]?.status, "matched")
    assert.equal(matched.lines[0]?.receiptId, "x-ultra")
    const shop = matchAuszug(
      [{ ...december, id: "shop", amount: 29.02, signed: -29.02, purpose: "Lidl", counterparty: "ABRECHNUNG KARTE" }],
      [{ ...receipt, id: "other", gross: 27, seller: "Lidl" }],
    )
    assert.equal(shop.lines[0]?.status, "open")
  })

  it("uses the fee-aware match when a receipt is attached to the Auszug line", () => {
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(actions, /auszugReceiptFitsLine/)
    assert.equal(actions.includes("auszugAmountMatches(line.amount, read.item.amount)"), false)
  })
})
