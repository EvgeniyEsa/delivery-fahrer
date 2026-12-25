import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  AUSZUG_CATEGORY_LABELS,
  applyAuszugCategory,
  auszugCategory,
  isAuszugCategory,
  preserveAuszugCategory,
} from "./finance-auszug.ts"

const refund = {
  id: "lieferung-2026-12-25-8",
  date: "2026-12-25",
  amount: 199,
  signed: 199,
  direction: "in" as const,
  counterparty: "PayPal",
  purpose: "Erhaltene Rückzahlungen",
  column: "lieferung" as const,
  bank: "paypal" as const,
}

describe("Auszug Betriebsausgabe category", () => {
  it("offers Betriebsausgabe in the booking category list", () => {
    assert.equal(AUSZUG_CATEGORY_LABELS.betriebsausgabe, "Betriebsausgabe")
    assert.equal(isAuszugCategory("betriebsausgabe"), true)
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    assert.match(select, /"betriebsausgabe"/)
  })

  it("keeps Betriebsausgabe after the user chooses it on a PayPal refund", () => {
    const marked = applyAuszugCategory([refund], refund.id, "betriebsausgabe")[0]!
    assert.equal(auszugCategory(marked), "betriebsausgabe")
    assert.equal(marked.betriebsausgabeExpense, true)
    assert.equal(marked.private, false)
    assert.equal(marked.investment, false)
    assert.equal(marked.printenExpense, false)
    assert.equal(marked.softwareExpense, false)
  })

  it("clears Betriebsausgabe and keeps the mark when the same booking is uploaded again", () => {
    const marked = applyAuszugCategory([refund], refund.id, "betriebsausgabe")
    const again = [{ ...refund, id: "again" }]
    assert.equal(auszugCategory(preserveAuszugCategory(marked, again)[0]!), "betriebsausgabe")
    const cleared = applyAuszugCategory(marked, refund.id, "")
    assert.equal(auszugCategory(cleared[0]!), "")
    assert.equal(cleared[0]?.betriebsausgabeExpense, false)
  })

  it("stores the Betriebsausgabe mark with the Auszug line", () => {
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(store, /betriebsausgabeExpense/)
  })

  it("keeps the chosen category in the select until the saved line comes back", () => {
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    assert.match(select, /useState/)
    assert.match(select, /setChosen/)
    assert.match(select, /chosen \?\? saved/)
    assert.match(select, /value=\{value\}/)
    const ledger = readFileSync(new URL("../app/(dashboard)/ledger/page.tsx", import.meta.url), "utf8")
    assert.match(ledger, /betriebsausgabeExpense: line.betriebsausgabeExpense/)
  })
})
