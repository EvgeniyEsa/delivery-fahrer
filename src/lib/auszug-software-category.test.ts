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
import { financeAmazonResult } from "./finance-amazon.ts"
import { broetliTaxRate } from "./combined-tax.ts"
import { gartenTaxLines } from "./finance-bank.ts"

const grok = {
  id: "garten-2026-12-01-17",
  date: "2026-12-01",
  amount: 117.64,
  signed: -117.64,
  direction: "out" as const,
  counterparty: "ABRECHNUNG KARTE",
  purpose: "GROK XAI//PALO ALTO/US 28-11-2026 Entgelt 2,14 EUR",
  column: "garten" as const,
  bank: "first" as const,
  private: true,
}

describe("Auszug software category", () => {
  it("offers Software in the booking category list", () => {
    assert.equal(AUSZUG_CATEGORY_LABELS.software, "Software")
    assert.equal(isAuszugCategory("software"), true)
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    assert.match(select, /"software"/)
    assert.match(select, /AUSZUG_CATEGORY_LABELS/)
  })

  it("moves a First Bank GROK payment to Brötli as software without VAT and clears private", () => {
    const marked = applyAuszugCategory([grok], grok.id, "software")[0]!
    assert.equal(auszugCategory(marked), "software")
    assert.equal(marked.softwareExpense, true)
    assert.equal(marked.private, false)
    assert.equal(marked.investment, false)
    assert.equal(marked.printenExpense, false)
    assert.equal(lineColumn(marked), "lieferung")
    assert.equal(broetliTaxRate(marked, "software"), 0)
    const finance = financeAmazonResult({ year: 2026, orders: [], lines: [marked] })
    assert.equal(finance.columns.lieferung, 117.64)
    assert.equal(finance.columns.garten, 0)
    assert.equal(gartenTaxLines([marked], 2026).length, 0)
  })

  it("keeps the software mark when the same First Bank booking is uploaded again", () => {
    const marked = applyAuszugCategory([grok], grok.id, "software")
    const again = [{ ...grok, id: "again", private: false }]
    assert.equal(auszugCategory(preserveAuszugCategory(marked, again)[0]!), "software")
    const cleared = applyAuszugCategory(marked, grok.id, "")
    assert.equal(auszugCategory(cleared[0]!), "")
    assert.equal(lineColumn({ ...cleared[0]!, column: "garten", bank: "first" }), "garten")
  })

  it("taxes a software booking at 0 percent even before a receipt is attached", () => {
    assert.equal(broetliTaxRate({ counterparty: "ABRECHNUNG KARTE", purpose: "GROK XAI" }, "software"), 0)
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /softwareExpense/)
  })
})
