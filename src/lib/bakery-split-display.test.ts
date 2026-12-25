import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { bakerySplitDisplay, receiptCardGross, receiptSplitBreakdown, receiptSplitDisplay } from "./bakery-split-display.ts"

describe("bakery split display", () => {
  it("shows the Printen-only sum separately from the Brötchen portion", () => {
    const shown = bakerySplitDisplay([
      { category: "broetli", gross: 153.84 },
      { category: "printen", gross: 69.75 },
    ])
    assert.ok(shown)
    assert.equal(shown.broetli, 153.84)
    assert.equal(shown.printen, 69.75)
    assert.equal(Math.round((shown.broetli + shown.printen) * 100) / 100, 223.59)
  })

  it("adds boxes to the Printen-only sum", () => {
    const shown = bakerySplitDisplay([
      { category: "broetli", gross: 153.84 },
      { category: "printen", gross: 60 },
      { category: "verpackung", gross: 9.75 },
    ])
    assert.ok(shown)
    assert.equal(shown.printen, 69.75)
    assert.equal(shown.broetli, 153.84)
  })

  it("does not invent a split for a receipt that has only one portion", () => {
    assert.equal(bakerySplitDisplay([{ category: "broetli", gross: 513.08 }]), null)
    assert.equal(bakerySplitDisplay([{ category: "printen", gross: 166.4 }]), null)
    assert.equal(bakerySplitDisplay([{ category: "printen", gross: 901 }]), null)
  })

  it("reads both portions from the saved halves of the same invoice", () => {
    const rows = [
      { id: "moss:broetli", seller: "Moss", invoiceNumber: "SR23222", category: "broetli", gross: 153.84 },
      { id: "moss:printen", seller: "Moss", invoiceNumber: "SR23222", category: "printen", gross: 69.75 },
    ]
    const shown = receiptSplitDisplay(rows, rows[0]!)
    assert.ok(shown)
    assert.equal(shown.printen, 69.75)
    assert.equal(shown.broetli, 153.84)
    assert.deepEqual(receiptSplitDisplay(rows, rows[1]!), shown)
  })

  it("labels both amounts on the upload preview and the saved receipt card", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /Printen:/)
    assert.match(inbox, /Brötchen:/)
    assert.match(inbox, /receiptSplitDisplay/)
    assert.match(inbox, /bakerySplitDisplay/)
    assert.match(inbox, /data-receipt-split-preview/)
    assert.match(inbox, /read\.broetliAmount/)
    assert.match(inbox, /read\.printenAmount/)
    const previewAt = inbox.indexOf("data-receipt-split-preview")
    const confirmAt = inbox.indexOf("Подтвердить и записать")
    assert.equal(previewAt > 0 && previewAt < confirmAt, true)
  })

  it("shows the full split invoice on the card and names where each part goes", () => {
    const november = [
      { id: "moss-a", seller: "Moss", invoiceNumber: "A", category: "broetli", gross: 153.89 },
      { id: "moss-b", seller: "Moss", invoiceNumber: "A", category: "printen", gross: 69.7 },
    ]
    const later = [
      { id: "moss-c", seller: "Moss", invoiceNumber: "B", category: "broetli", gross: 153.84 },
      { id: "moss-d", seller: "Moss", invoiceNumber: "B", category: "printen", gross: 166.4 },
    ]
    assert.equal(receiptCardGross(november, november[0]!), 223.59)
    assert.equal(receiptCardGross(november, november[1]!), 223.59)
    assert.equal(receiptCardGross(later, later[0]!), 320.24)
    assert.equal(receiptCardGross([{ id: "plain", seller: "Aral", category: "fuel", gross: 40 }], { id: "plain", seller: "Aral", category: "fuel", gross: 40 }), 40)
    assert.deepEqual(receiptSplitBreakdown(november, november[0]!), [
      "Brötchen 153,89 — доставка Brötli",
      "Printen 69,70 — Printen",
    ])
    assert.deepEqual(receiptSplitBreakdown(later, later[1]!), [
      "Brötchen 153,84 — доставка Brötli",
      "Printen 166,40 — Printen",
    ])
    assert.deepEqual(receiptSplitBreakdown([{ id: "plain", seller: "Moss", category: "broetli", gross: 153.89 }], { id: "plain", seller: "Moss", category: "broetli", gross: 153.89 }), [])
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /receiptCardGross/)
    assert.match(inbox, /receiptSplitBreakdown/)
    assert.match(inbox, /data-receipt-split-breakdown/)
  })
})
