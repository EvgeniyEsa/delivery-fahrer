import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { parseManualInvoiceNumber } from "./invoice-math.ts"

describe("manual invoice number in admin", () => {
  it("accepts a typed Rechnung number and a plain serial", () => {
    assert.deepEqual(parseManualInvoiceNumber("R26-1824", 2026), { ok: true, number: "R26-1824", serial: 1824 })
    assert.deepEqual(parseManualInvoiceNumber(" 1824 ", 2026), { ok: true, number: "R26-1824", serial: 1824 })
    assert.deepEqual(parseManualInvoiceNumber("r26-1824", 2026), { ok: true, number: "R26-1824", serial: 1824 })
  })

  it("rejects an empty, broken, or foreign-year number", () => {
    assert.equal(parseManualInvoiceNumber("", 2026).ok, false)
    assert.equal(parseManualInvoiceNumber("счёт", 2026).ok, false)
    assert.equal(parseManualInvoiceNumber("R25-1824", 2026).ok, false)
    assert.equal(parseManualInvoiceNumber("R26-0", 2026).ok, false)
  })

  it("asks the admin board for the number and saves that number", () => {
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/invoices/actions.ts", import.meta.url), "utf8")
    const save = board.slice(board.indexOf("function save()"), board.indexOf("function startEdit"))
    assert.match(board, /Номер счёта/)
    assert.match(board, /invoiceNumber/)
    assert.match(save, /invoiceNumber/)
    assert.match(save, /createInvoice\(\{[\s\S]*number,/)
    assert.match(actions, /number: string/)
    assert.match(actions, /saveInvoice\(input\)/)
    assert.match(actions, /requireOfficeSession\(\)/)
  })

  it("keeps Printen invoices automatic and ignores a typed number from that portal", () => {
    const printen = readFileSync(new URL("../app/printen/rechnung/page.tsx", import.meta.url), "utf8")
    const slip = readFileSync(new URL("../components/slip-rechnung.tsx", import.meta.url), "utf8")
    const upload = readFileSync(new URL("../components/amazon-invoice-upload.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/invoices/actions.ts", import.meta.url), "utf8")
    const createAmazon = actions.slice(actions.indexOf("export async function createAmazonInvoice"))
    assert.match(printen, /номер \{office \? "вписывается" : `\$\{nextNumber\} ставится`\}/)
    assert.match(printen, /manualNumber=\{office\}/)
    assert.match(slip, /manualNumber = false/)
    assert.match(upload, /manualNumber/)
    assert.match(actions, /async function canBuildInvoice\(\) \{\n  return \(await hasOfficeSession\(\)\) \|\| \(await hasPrintenSession\(\)\)/)
    assert.match(createAmazon, /hasOfficeSession\(\)/)
    assert.match(createAmazon, /office \? input : \{ \.\.\.input, number: undefined \}/)
  })

  it("lets the admin Amazon upload take a typed number", () => {
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    const ledger = readFileSync(new URL("../app/(dashboard)/ledger/rechnung/page.tsx", import.meta.url), "utf8")
    assert.match(board, /<AmazonInvoiceUpload[\s\S]*manualNumber/)
    assert.match(ledger, /manualNumber/)
  })
})
