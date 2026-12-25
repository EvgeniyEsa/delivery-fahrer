import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugAmountTone } from "./finance-auszug.ts"
import { receiptMatchTextTone } from "./receipt-match-tone.ts"

describe("Receipt match text tone", () => {
  it("keeps Auszug amounts red for payments and green for income", () => {
    assert.match(auszugAmountTone(-168.86), /text-red-600/)
    assert.match(auszugAmountTone(9.52), /text-green-600/)
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const row = inbox.slice(inbox.indexOf("function AuszugRow"), inbox.indexOf("function AuszugPaperclip"))
    assert.match(row, /auszugAmountTone\(line\.signed\)/)
    assert.equal(row.includes("auszugMatchTextTone"), false)
    assert.equal(row.includes("data-auszug-match"), false)
  })

  it("paints matched receipt cards green and unmatched receipt cards gray", () => {
    assert.equal(receiptMatchTextTone("matched"), "text-green-700")
    assert.equal(receiptMatchTextTone("open"), "text-muted-foreground")
    assert.equal(receiptMatchTextTone("amount"), "text-muted-foreground")
    assert.equal(receiptMatchTextTone(undefined), "text-muted-foreground")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(receipts, /receiptMatchTextTone/)
    assert.match(receipts, /data-receipt-match=/)
    assert.match(receipts, /data-carousel-caption/)
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /withAmazonSettlementAuszugLines/)
    assert.match(page, /printenTaxLinesFromAmazonInvoices/)
  })
})
