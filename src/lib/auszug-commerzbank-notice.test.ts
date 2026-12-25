import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { COMMERZBANK_PAYMENT_NOTICE, auszugJumpShowsCommerzbankNotice } from "./auszug-jump.ts"
import { matchAuszug, parseAuszug } from "./finance-auszug.ts"

describe("Commerzbank match notice", () => {
  it("opens the Commerzbank notice when the matched payment is not in the current Auszug table", () => {
    assert.equal(COMMERZBANK_PAYMENT_NOTICE, "Оплата была через Коммерцбанк")
    assert.equal(auszugJumpShowsCommerzbankNotice({ bank: "commerzbank", column: "printen", lineVisible: false }), true)
    assert.equal(auszugJumpShowsCommerzbankNotice({ bank: "commerzbank", column: "printen", lineVisible: true }), true)
    assert.equal(auszugJumpShowsCommerzbankNotice({ bank: "commerzbank", column: "lieferung", lineVisible: true }), false)
    assert.equal(auszugJumpShowsCommerzbankNotice({ bank: "commerzbank", column: "lieferung", lineVisible: false }), true)
    assert.equal(auszugJumpShowsCommerzbankNotice({ bank: "revolut", column: "printen", lineVisible: false }), false)
    assert.equal(auszugJumpShowsCommerzbankNotice({ bank: "paypal", column: "lieferung", lineVisible: true }), false)
  })

  it("keeps the Commerzbank bank on the receipt match for a Moss payment", () => {
    const lines = parseAuszug("2026-11-13;-223,59;Baeckerei Moss GmbH;Rechnung\n").map((line) => ({
      ...line,
      column: "lieferung" as const,
      bank: "commerzbank" as const,
    }))
    const matched = matchAuszug(lines, [
      { id: "moss-print", date: "2026-11-10", dateRecognized: true, gross: 223.59, seller: "Moss", category: "printen" },
    ])
    assert.equal(matched.receipts[0]?.status, "matched")
    assert.equal(matched.receipts[0]?.bank, "commerzbank")
  })

  it("shows the Commerzbank notice from the receipt match button", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(inbox, /COMMERZBANK_PAYMENT_NOTICE/)
    assert.match(inbox, /auszugJumpShowsCommerzbankNotice/)
    assert.match(inbox, /data-commerzbank-notice/)
    assert.match(inbox, /Оплата была через Коммерцбанк|COMMERZBANK_PAYMENT_NOTICE/)
    assert.match(page, /auszug=\{auszug\.receipts\}/)
    assert.match(page, /matchedAuszugExpenseEntries/)
  })
})
