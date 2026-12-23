import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { documentFile } from "./printen-expense-file.ts"
import { invoiceRowsFromPdf } from "./printen-invoice-pdf.ts"
import { readEmbeddedInvoice } from "./receipt-invoice.ts"

describe("pdf invoice bytes", () => {
  it("keeps the original PDF after the text is read", async () => {
    const bytes = new Uint8Array(readFileSync(new URL("./fixtures/plain.pdf", import.meta.url)))
    const size = bytes.byteLength
    await invoiceRowsFromPdf(bytes)
    assert.equal(bytes.byteLength, size)
    assert.equal(documentFile(bytes)?.ext, "pdf")
  })

  it("keeps the original PDF after the electronic invoice is read", async () => {
    const bytes = new Uint8Array(readFileSync(new URL("./fixtures/baker-invoice.pdf", import.meta.url)))
    const size = bytes.byteLength
    await readEmbeddedInvoice(bytes)
    assert.equal(bytes.byteLength, size)
    assert.equal(documentFile(bytes)?.ext, "pdf")
  })

  it("still reads the baker invoice after the text reader already opened the same file", async () => {
    const bytes = new Uint8Array(readFileSync(new URL("./fixtures/baker-invoice.pdf", import.meta.url)))
    await invoiceRowsFromPdf(bytes)
    assert.deepEqual(await readEmbeddedInvoice(bytes), {
      seller: "Heidbüchel",
      amount: 513.08,
      date: "2026-11-23",
    })
    assert.equal(documentFile(bytes)?.ext, "pdf")
  })
})
