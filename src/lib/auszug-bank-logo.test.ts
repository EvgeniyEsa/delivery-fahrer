import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugShownBankKey, auszugShownBankLabel, FINANCE_BANK_MARK } from "./finance-bank.ts"

describe("Auszug bank logo", () => {
  it("uses the First Bank logo instead of the name on a Gartenarbeit line", () => {
    const line = { date: "2026-11-23", signed: -8.06, bank: "first" as const, column: "garten" as const }
    assert.equal(auszugShownBankKey(line, "garten"), "first")
    assert.equal(FINANCE_BANK_MARK.first, "/finance/first-bank.svg")
    assert.equal(auszugShownBankLabel(line, "garten"), "First Bank")
  })

  it("uses the PayPal and Commerzbank logos on Brötli lines", () => {
    assert.equal(auszugShownBankKey({ date: "2026-11-01", signed: -7, bank: "paypal", column: "lieferung" }, "lieferung"), "paypal")
    assert.equal(FINANCE_BANK_MARK.paypal, "/finance/paypal.svg")
    assert.equal(auszugShownBankKey({ date: "2026-11-01", signed: -20, bank: "commerzbank", column: "lieferung" }, "lieferung"), "commerzbank")
    assert.equal(FINANCE_BANK_MARK.commerzbank, "/finance/commerzbank.svg")
  })

  it("uses the Revolut logo on a Printen line", () => {
    assert.equal(auszugShownBankKey({ date: "2026-11-30", signed: 10, bank: "revolut", column: "printen" }, "printen"), "revolut")
    assert.equal(FINANCE_BANK_MARK.revolut, "/finance/revolut.svg")
  })

  it("keeps the source bank logo when a Commerzbank debit is shown in Printen", () => {
    const line = { date: "2026-12-01", signed: -46.41, bank: "commerzbank" as const, column: "lieferung" as const, printenExpense: true }
    assert.equal(auszugShownBankKey(line, "printen"), "commerzbank")
    assert.equal(auszugShownBankLabel(line, "printen"), "Commerzbank")
  })

  it("keeps the Amazon name when the line has no bank logo", () => {
    const fee = { date: "2026-11-30", signed: -1045.06, column: "printen" as const, bankLabel: "Amazon" }
    assert.equal(auszugShownBankKey(fee, "printen"), "")
    assert.equal(auszugShownBankLabel(fee, "printen"), "Amazon")
  })

  it("puts the bank logo in the Auszug row and keeps the name only as the image label", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const row = inbox.slice(inbox.indexOf("function AuszugRow"), inbox.indexOf("function AuszugPaperclip"))
    const cell = inbox.slice(inbox.indexOf("function AuszugBankCell"), inbox.indexOf("function BankMark"))
    assert.match(row, /AuszugBankCell/)
    assert.match(cell, /data-auszug-bank-logo/)
    assert.match(cell, /auszugShownBankKey\(line, column\)/)
    assert.match(cell, /alt=\{auszugShownBankLabel\(line, column\)\}/)
    assert.equal(row.includes(">{auszugShownBankLabel(line, column)}<"), false)
    assert.equal(cell.includes(">{auszugShownBankLabel(line, column)}<"), false)
    assert.match(cell, /data-auszug-source-bank/)
    assert.match(inbox, /FINANCE_BANK_MARK/)
  })
})
