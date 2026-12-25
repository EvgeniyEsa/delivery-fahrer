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
import { lineColumn } from "./finance-bank.ts"
import { financeAmazonResult, scopeFinanceAmazonResult } from "./finance-amazon.ts"

const refunds = {
  id: "lieferung-2026-12-25-2",
  date: "2026-12-25",
  amount: 369.46,
  signed: -369.46,
  direction: "out" as const,
  counterparty: "PayPal",
  purpose: "Gesendete Rückzahlungen",
  column: "lieferung" as const,
  bank: "paypal" as const,
}

const fee = {
  id: "lieferung-2026-12-25-3",
  date: "2026-12-25",
  amount: 151.11,
  signed: -151.11,
  direction: "out" as const,
  counterparty: "PayPal",
  purpose: "Transaktionsgebühren",
  column: "lieferung" as const,
  bank: "paypal" as const,
}

const sale = {
  id: "lieferung-2026-12-25-1",
  date: "2026-12-25",
  amount: 2957.94,
  signed: 2957.94,
  direction: "in" as const,
  counterparty: "PayPal",
  purpose: "Erhaltene Zahlungen",
  column: "lieferung" as const,
  bank: "paypal" as const,
}

describe("Auszug Brötli-Ausgabe category", () => {
  it("offers Brötli-Ausgabe and keeps Printen-Ausgabe as a separate category", () => {
    assert.equal(AUSZUG_CATEGORY_LABELS.broetli, "Brötli-Ausgabe")
    assert.equal(AUSZUG_CATEGORY_LABELS.printen, "Printen-Ausgabe")
    assert.equal(isAuszugCategory("broetli"), true)
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    assert.match(select, /"broetli"/)
  })

  it("marks PayPal customer refunds as Brötli-Ausgabe and keeps them out of Printen", () => {
    const marked = applyAuszugCategory([refunds], refunds.id, "broetli")
    assert.equal(auszugCategory(marked[0]!), "broetli")
    assert.equal(marked[0]?.broetliExpense, true)
    assert.equal(marked[0]?.printenExpense, false)
    assert.equal(lineColumn(marked[0]!), "lieferung")
    const finance = scopeFinanceAmazonResult(financeAmazonResult({ year: 2026, quarter: 4, orders: [], lines: marked }), "lieferung")
    assert.equal(finance.expenses, 369.46)
    const printen = scopeFinanceAmazonResult(financeAmazonResult({ year: 2026, quarter: 4, orders: [], lines: marked }), "printen")
    assert.equal(printen.expenses, 0)
  })

  it("clears a Printen mark when the same refund is set to Brötli-Ausgabe", () => {
    const printen = applyAuszugCategory([refunds], refunds.id, "printen")
    assert.equal(lineColumn(printen[0]!), "printen")
    const broetli = applyAuszugCategory(printen, refunds.id, "broetli")
    assert.equal(auszugCategory(broetli[0]!), "broetli")
    assert.equal(broetli[0]?.printenExpense, false)
    assert.equal(lineColumn(broetli[0]!), "lieferung")
  })

  it("saves PayPal Transaktionsgebühren as Brötli-Ausgabe and reduces Brötli income instead of adding an expense", () => {
    const marked = applyAuszugCategory([fee], fee.id, "broetli")
    assert.equal(auszugCategory(marked[0]!), "broetli")
    assert.equal(marked[0]?.broetliExpense, true)
    assert.equal(marked[0]?.printenExpense, false)
    const result = financeAmazonResult({ year: 2026, quarter: 4, orders: [], lines: [sale, marked[0]!] })
    assert.equal(result.lieferungIncome, 2806.83)
    assert.equal(result.expenses, 0)
    assert.equal(result.columns.lieferung, 0)
    assert.equal(result.columns.printen, 0)
    const again = [{ ...fee, id: "again", broetliExpense: false }]
    assert.equal(auszugCategory(preserveAuszugCategory(marked, again)[0]!), "broetli")
  })

  it("keeps Brötli-Ausgabe when the same PayPal booking is uploaded again", () => {
    const marked = applyAuszugCategory([refunds], refunds.id, "broetli")
    const again = [{ ...refunds, id: "again", broetliExpense: false }]
    assert.equal(auszugCategory(preserveAuszugCategory(marked, again)[0]!), "broetli")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(store, /broetliExpense/)
  })
})
