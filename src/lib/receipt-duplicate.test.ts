import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { receiptInvoiceNumber } from "./receipt-number.ts"
import { findDuplicateReceipt, receiptDuplicateIds, receiptDuplicateWarning, receiptSellerName } from "./receipt-duplicate.ts"

const stored = [
  { id: "moss-1", date: "2026-11-20", category: "printen", gross: 166.4, seller: "Moss" },
  { id: "fuel-1", date: "2026-03-12", category: "fuel", gross: 64.2, seller: "Aral" },
]

describe("receipt duplicate", () => {
  it("matches the same date, category, amount and vendor", () => {
    const hit = findDuplicateReceipt(stored, { date: "2026-11-20", category: "printen", gross: 166.4, seller: "Moss" })
    assert.equal(hit?.id, "moss-1")
  })

  it("does not match when date, category, amount or vendor differs", () => {
    assert.equal(findDuplicateReceipt(stored, { date: "2026-11-21", category: "printen", gross: 166.4, seller: "Moss" }), null)
    assert.equal(findDuplicateReceipt(stored, { date: "2026-11-20", category: "broetli", gross: 166.4, seller: "Moss" }), null)
    assert.equal(findDuplicateReceipt(stored, { date: "2026-11-20", category: "printen", gross: 166.41, seller: "Moss" }), null)
    assert.equal(findDuplicateReceipt(stored, { date: "2026-11-20", category: "printen", gross: 166.4, seller: "Kockartz" }), null)
  })

  it("treats an empty vendor as the stored blank name", () => {
    assert.equal(receiptSellerName("  "), "Без названия")
    const hit = findDuplicateReceipt(
      [{ id: "blank", date: "2026-01-02", category: "other", gross: 10, seller: "Без названия" }],
      { date: "2026-01-02", category: "other", gross: 10, seller: "" },
    )
    assert.equal(hit?.id, "blank")
  })

  it("names the existing vendor, date and amount in the warning", () => {
    const warning = receiptDuplicateWarning(stored[0])
    assert.match(warning, /Moss/)
    assert.match(warning, /2026-11-20/)
    assert.match(warning, /166,40|166\.40/)
    assert.match(warning, /уже есть/)
  })

  it("treats two downloads of the same invoice as one document when the filename differs", () => {
    const first = receiptInvoiceNumber("Rechnungs-Nr:\n00023222", "SR00023222 (chip 3).pdf")
    const second = receiptInvoiceNumber("Rechnung\nSR00023222", "SR00023222 (chip 5).pdf")
    assert.equal(first, "SR23222")
    assert.equal(second, first)
    const hit = findDuplicateReceipt(
      [{ id: "moss-file", date: "2026-12-01", category: "printen", gross: 10, seller: "Moss", invoiceNumber: first }],
      { date: "2026-01-01", category: "printen", gross: 99, seller: "Moss", invoiceNumber: second, fileName: "SR00023222 (chip 5).pdf" },
    )
    assert.equal(hit?.id, "moss-file")
    assert.match(receiptDuplicateWarning({ seller: "Moss", date: "2026-11-20", gross: 166.4, invoiceNumber: first }), /SR23222/)
  })

  it("does not match a different invoice number", () => {
    assert.equal(
      findDuplicateReceipt(
        [{ id: "a", date: "2026-11-20", category: "printen", gross: 166.4, seller: "Moss", invoiceNumber: "SR23222" }],
        { date: "2026-11-20", category: "printen", gross: 166.4, seller: "Moss", invoiceNumber: "SR23223" },
      ),
      null,
    )
    assert.equal(
      findDuplicateReceipt(
        [{ id: "old-dhl", date: "2026-12-23", category: "versand", gross: 60.9, seller: "DHL" }],
        { date: "2026-12-23", category: "versand", gross: 60.9, seller: "DHL", invoiceNumber: "DOF-261209ZA8FPAGUENBR-0062279125" },
      ),
      null,
    )
    assert.equal(
      receiptDuplicateIds([
        { id: "old-dhl", date: "2026-12-23", category: "versand", gross: 60.9, seller: "DHL" },
        { id: "new-dhl", date: "2026-12-23", category: "versand", gross: 60.9, seller: "DHL", invoiceNumber: "DOF-261209ZA8FPAGUENBR-0062279125" },
      ]).size,
      0,
    )
    assert.equal(
      findDuplicateReceipt(
        [{ id: "a", date: "2026-11-20", category: "printen", gross: 1, seller: "Moss", invoiceNumber: "SR23222" }],
        { date: "2026-01-01", category: "printen", gross: 2, seller: "Moss", invoiceNumber: "SR23223" },
      ),
      null,
    )
  })

  it("does not match the same invoice number from another vendor or the other half of a mixed invoice", () => {
    assert.equal(
      findDuplicateReceipt(
        [{ id: "moss", date: "2026-11-20", category: "printen", gross: 166.4, seller: "Moss", invoiceNumber: "SR23222" }],
        { date: "2026-01-01", category: "printen", gross: 1, seller: "Kockartz", invoiceNumber: "SR23222" },
      ),
      null,
    )
    assert.equal(
      findDuplicateReceipt(
        [{ id: "buns", date: "2026-11-20", category: "broetli", gross: 153.84, seller: "Moss", invoiceNumber: "SR23222" }],
        { date: "2026-11-20", category: "printen", gross: 166.4, seller: "Moss", invoiceNumber: "SR23222" },
      ),
      null,
    )
  })

  it("reads Kockartz, Heidbüchel and Scherpel invoice numbers", () => {
    assert.equal(receiptInvoiceNumber("Rechnung 202/5350/13832", "20250085_00238_160125131717.PDF"), "202/5350/13832")
    assert.equal(receiptInvoiceNumber("Rechnungsnummer: 3023 23.11.2026", "Rechnung 3023.pdf"), "3023")
    assert.equal(receiptInvoiceNumber("DHL Paket GmbH\nRechnungsnummer: 1815224760", "1815224760 (1).pdf"), "1815224760")
    assert.equal(receiptInvoiceNumber("Rechnung VK-RE-25-0000001197", "Rechnung VK-RE-25-0000001197.pdf"), "VK-RE-25-1197")
    assert.equal(
      receiptInvoiceNumber("Rechnungsnummer E006FFB231", "DOF-261209ZA8FPAGUENBR-0062279125 Kopie.pdf"),
      "DOF-261209ZA8FPAGUENBR-0062279125",
    )
    assert.equal(receiptInvoiceNumber("Invoice reference: TESTREF123", "invoice.pdf"), "TESTREF123")
  })

  it("shows the duplicate in bright red before and after upload and on the receipt list", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const store = readFileSync(new URL("./receipt-store.ts", import.meta.url), "utf8")
    assert.match(inbox, /findDuplicateReceipt/)
    assert.match(inbox, /receiptDuplicateWarning/)
    assert.match(inbox, /bg-red-600/)
    assert.match(inbox, /text-white/)
    assert.match(store, /findDuplicateReceipt/)
    assert.match(store, /existing/)
    assert.match(store, /invoiceNumber/)
    assert.match(inbox, /invoiceNumber/)
  })
})
