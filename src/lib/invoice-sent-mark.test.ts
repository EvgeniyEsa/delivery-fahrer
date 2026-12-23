import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { applyInvoiceSentMark, invoiceReadyToSend } from "./invoice-sent-mark.ts"

describe("manual invoice sent mark", () => {
  it("marks and clears the sent date only when asked", () => {
    const marked = applyInvoiceSentMark({ sentAt: null, sentTo: "" }, true, "2026-12-19T17:00:00.000Z", "boris@example.com")
    assert.equal(marked.sentAt, "2026-12-19T17:00:00.000Z")
    assert.equal(marked.sentTo, "boris@example.com")
    const cleared = applyInvoiceSentMark(marked, false, "2026-12-19T18:00:00.000Z", "boris@example.com")
    assert.equal(cleared.sentAt, null)
    assert.equal(cleared.sentTo, "")
  })

  it("blocks sending only while the mark is set", () => {
    assert.equal(invoiceReadyToSend({ email: "a@b.c", sentAt: null }), true)
    assert.equal(invoiceReadyToSend({ email: "a@b.c", sentAt: "2026-12-19T17:00:00.000Z" }), false)
    assert.equal(invoiceReadyToSend({ email: "", sentAt: null }), false)
  })

  it("does not mark an invoice sent just because the letter left", () => {
    const invoices = readFileSync(new URL("./invoices.ts", import.meta.url), "utf8")
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/invoices/actions.ts", import.meta.url), "utf8")
    assert.equal(invoices.includes("invoice.sentAt = new Date()"), false)
    assert.match(invoices, /invoiceReadyToSend/)
    assert.match(board, /Отметить отправленным/)
    assert.match(board, /Снять отметку/)
    assert.match(actions, /setInvoiceSentMark/)
  })
})
