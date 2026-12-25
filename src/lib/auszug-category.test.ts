import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  AUSZUG_CATEGORY_LABELS,
  applyAuszugCategory,
  auszugCategory,
  auszugIsInvestment,
  parseAuszug,
  preserveAuszugCategory,
} from "./finance-auszug.ts"
import { lineColumn } from "./finance-bank.ts"
import { financeAmazonResult } from "./finance-amazon.ts"
import { printenFinanceEntries } from "./printen-finance.ts"

describe("Auszug line category", () => {
  it("loads a new booking without investment, private or Printen marks", () => {
    const own = parseAuszug("2026-09-26;100,00;Zahlung von EVGENII ESAULKO;Zahlung")
    const google = parseAuszug("2026-07-28;49,33;Google Pay Einzahlung von *6504;Google Pay")
    const shop = parseAuszug("2026-12-01;-46,41;Lizenzero;Lizenz")
    assert.equal(auszugCategory(own[0]!), "")
    assert.equal(auszugCategory(google[0]!), "")
    assert.equal(auszugCategory(shop[0]!), "")
    assert.equal(auszugIsInvestment(own[0]!), false)
    assert.equal(auszugIsInvestment(google[0]!), false)
    assert.equal(own[0]?.investment, undefined)
    assert.equal(shop[0]?.private, undefined)
  })

  it("lets the user set one category and keeps it when the same booking is uploaded again", () => {
    const lines = parseAuszug("2026-12-01;-46,41;Lizenzero;Lizenz")
    const marked = applyAuszugCategory(lines, lines[0]?.id ?? "", "printen")
    assert.equal(auszugCategory(marked[0]!), "printen")
    assert.equal(marked[0]?.printenExpense, true)
    assert.equal(marked[0]?.private, false)
    assert.equal(marked[0]?.investment, false)
    const cleared = applyAuszugCategory(marked, lines[0]?.id ?? "", "")
    assert.equal(auszugCategory(cleared[0]!), "")
    const again = parseAuszug("2026-12-01;-46,41;Lizenzero;Lizenz").map((line) => ({ ...line, id: "again" }))
    assert.equal(auszugCategory(preserveAuszugCategory(marked, again)[0]!), "printen")
    assert.equal(auszugCategory(preserveAuszugCategory(cleared, again)[0]!), "")
    const fresh = parseAuszug("2026-09-26;100,00;Zahlung von EVGENII ESAULKO;Zahlung")
    assert.equal(auszugCategory(preserveAuszugCategory([], fresh)[0]!), "")
  })

  it("counts a manual Printen mark in the Printen account and leaves the bank line on its own upload", () => {
    const marked = {
      id: "b-lizenz",
      date: "2026-12-01",
      amount: 46.41,
      signed: -46.41,
      direction: "out" as const,
      counterparty: "Lizenzero",
      purpose: "Lizenz",
      column: "lieferung" as const,
      bank: "commerzbank" as const,
      printenExpense: true,
    }
    assert.equal(lineColumn(marked), "printen")
    const entries = printenFinanceEntries([marked], [])
    assert.equal(entries[0]?.id, "b-lizenz")
    assert.equal(entries[0]?.amount, 46.41)
    const finance = financeAmazonResult({ year: 2026, orders: [], lines: [marked] })
    assert.equal(finance.columns.printen, 46.41)
    assert.equal(finance.columns.lieferung, 0)
  })

  it("counts investment only after the user marks the credit", () => {
    const own = parseAuszug("2026-09-26;100,00;Zahlung von EVGENII ESAULKO;Zahlung")[0]!
    assert.equal(auszugIsInvestment(own), false)
    assert.equal(auszugIsInvestment({ ...own, investment: true }), true)
    assert.equal(auszugIsInvestment({ ...own, investment: true, signed: -100 }), false)
  })

  it("puts a compact category select on Finanzbericht and ledger rows and does not restore the paperclip", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    const board = readFileSync(new URL("../components/printen-ledger-board.tsx", import.meta.url), "utf8")
    const ledger = readFileSync(new URL("../app/(dashboard)/ledger/page.tsx", import.meta.url), "utf8")
    const lib = readFileSync(new URL("./finance-auszug.ts", import.meta.url), "utf8")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.equal(AUSZUG_CATEGORY_LABELS.printen, "Printen-Ausgabe")
    assert.equal(AUSZUG_CATEGORY_LABELS.investment, "Investition")
    assert.equal(AUSZUG_CATEGORY_LABELS.private, "Privat")
    assert.equal(AUSZUG_CATEGORY_LABELS.software, "Software")
    assert.equal(AUSZUG_CATEGORY_LABELS.storno, "Storno")
    assert.match(inbox, /AuszugCategorySelect/)
    assert.match(inbox, /summary-zebra/)
    assert.equal(inbox.includes("InvestmentToggle"), false)
    assert.equal(inbox.includes("PrivateToggle"), false)
    assert.match(select, /<select/)
    assert.match(select, /AUSZUG_CATEGORY_LABELS/)
    assert.match(board, /AuszugCategorySelect/)
    assert.match(ledger, /categoryEdit/)
    assert.equal(board.includes("ledger-line-clip"), false)
    assert.equal(lib.includes("ownerDeposit"), false)
    assert.equal(store.includes("auszugIsInvestment(row)"), false)
    assert.match(store, /preserveAuszugCategory/)
  })
})
