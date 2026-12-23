import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { acceptProfitDocument, type ProfitDocumentRef } from "./profit-documents.ts"

const invoice: ProfitDocumentRef = {
  id: "inv-3050",
  kind: "purchase-invoice",
  number: "3050",
  date: "2026-12-01",
  contentHash: "aaa",
}

describe("profit document deduplication", () => {
  it("warns and refuses a second invoice with the same number and date", () => {
    const again = acceptProfitDocument([invoice], { ...invoice, id: "inv-copy", contentHash: "bbb" })
    assert.equal(again.ok, false)
    if (!again.ok) {
      assert.equal(again.duplicate, true)
      assert.match(again.warning, /уже загружен/)
    }
  })

  it("warns when the same file content is uploaded again", () => {
    const again = acceptProfitDocument([invoice], { ...invoice, id: "other", number: "9999", date: "2026-12-02" })
    assert.equal(again.ok, false)
  })

  it("accepts a different invoice number", () => {
    const next = acceptProfitDocument([invoice], { ...invoice, id: "inv-3051", number: "3051", contentHash: "ccc" })
    assert.equal(next.ok, true)
  })

  it("refuses a repeated fuel receipt and a repeated expense receipt", () => {
    const fuel: ProfitDocumentRef = { id: "fuel-1", kind: "fuel-receipt", number: "77", date: "2026-11-12", contentHash: "fuel" }
    const other: ProfitDocumentRef = { id: "exp-1", kind: "expense-receipt", number: "12", date: "2026-10-03", contentHash: "exp" }
    assert.equal(acceptProfitDocument([fuel], { ...fuel, id: "fuel-2" }).ok, false)
    assert.equal(acceptProfitDocument([other], { ...other, id: "exp-2", contentHash: "other" }).ok, false)
  })

  it("refuses a repeated bank statement with the same bank, period and content", () => {
    const statement: ProfitDocumentRef = {
      id: "auszug-1",
      kind: "bank-statement",
      number: "",
      date: "2026-12-31",
      contentHash: "stmt",
      bank: "Sparkasse",
      periodFrom: "2026-10-01",
      periodTo: "2026-12-31",
    }
    assert.equal(acceptProfitDocument([statement], { ...statement, id: "auszug-2" }).ok, false)
    assert.equal(acceptProfitDocument([statement], { ...statement, id: "auszug-3", contentHash: "new", periodTo: "2026-11-30" }).ok, true)
  })
})
