import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugListTopSelector } from "./auszug-jump.ts"

describe("Auszug jump arrow", () => {
  it("points the up arrow at the top of the Auszug list", () => {
    assert.equal(auszugListTopSelector("lieferung"), '[data-auszug-list="lieferung"]')
    assert.equal(auszugListTopSelector("garten"), '[data-auszug-list="garten"]')
    assert.equal(auszugListTopSelector("printen"), '[data-auszug-list="printen"]')
  })

  it("puts an up arrow in the bottom right corner that returns to the last chosen receipt line", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const arrow = readFileSync(new URL("../components/auszug-jump-arrow.tsx", import.meta.url), "utf8")
    const table = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(page, /AuszugJumpArrow/)
    assert.match(arrow, /data-auszug-jump-up/)
    assert.match(arrow, /fixed/)
    assert.match(arrow, /bottom-4/)
    assert.match(arrow, /right-4/)
    assert.match(arrow, /scrollIntoView/)
    assert.match(arrow, /readAuszugJumpTarget/)
    assert.match(arrow, /auszugLineSelector/)
    assert.match(table, /data-auszug-list=\{column\}/)
    const columns = readFileSync(new URL("../components/finance-columns.tsx", import.meta.url), "utf8")
    assert.match(columns, /setAuszugJumpColumn/)
    const mark = receipts.slice(receipts.indexOf("function AuszugMark"), receipts.indexOf("function receiptMatchClosed"))
    assert.match(mark, /rememberAuszugJumpTarget/)
    assert.equal(mark.includes("scrollToAuszugLine(id, column)"), false)
    assert.match(mark, /scrollToAuszugLine\(match\.lineId, column\)/)
    assert.match(mark, /auszugJumpShowsCommerzbankNotice/)
    const saved = receipts.slice(receipts.indexOf("if (!saved.auszugLineId)"), receipts.indexOf("const allowed"))
    assert.match(saved, /rememberAuszugJumpTarget/)
    assert.equal(saved.includes("scrollIntoView"), false)
  })
})
