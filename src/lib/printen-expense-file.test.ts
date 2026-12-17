import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { documentFile, expenseUploadKind, rowsFromOcrText } from "./printen-expense-file.ts"

function bytes(text: string) {
  return new TextEncoder().encode(text)
}

describe("expense file upload", () => {
  it("recognises a JPEG photo", () => {
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
    assert.equal(expenseUploadKind(photo), "jpeg")
    assert.deepEqual(documentFile(photo), { ext: "jpg", type: "image/jpeg" })
  })

  it("recognises a PNG screenshot", () => {
    const shot = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
    assert.equal(expenseUploadKind(shot), "png")
    assert.deepEqual(documentFile(shot), { ext: "png", type: "image/png" })
  })

  it("keeps a PDF invoice", () => {
    const pdf = bytes("%PDF-1.7")
    assert.equal(expenseUploadKind(pdf), "pdf")
    assert.deepEqual(documentFile(pdf), { ext: "pdf", type: "application/pdf" })
  })

  it("names an iPhone HEIC photo so it can be rejected", () => {
    const heic = new Uint8Array(12)
    heic.set(bytes("ftypheic"), 4)
    assert.equal(expenseUploadKind(heic), "heic")
    assert.equal(documentFile(heic), null)
  })

  it("rejects a text file and a truncated header", () => {
    assert.equal(expenseUploadKind(bytes("Rechnung 12,00")), null)
    assert.equal(expenseUploadKind(new Uint8Array([0xff, 0xd8])), null)
    assert.equal(documentFile(bytes("not a bill")), null)
  })

  it("turns photo text into rows the expense reader can use", () => {
    const rows = rowsFromOcrText("Rechnung Nr. 100\r\n\nDatum: 16.12.2026  \nGesamtbetrag   12,50 €\n")
    assert.deepEqual(rows, ["Rechnung Nr. 100", "Datum: 16.12.2026", "Gesamtbetrag 12,50 €"])
  })

  it("drops a photo that has no readable text", () => {
    assert.deepEqual(rowsFromOcrText(" \n\t\n"), [])
  })
})