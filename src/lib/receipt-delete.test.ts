import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { dropReceipt, dropReceiptDocument, dropReceiptFile, receiptDeleteId } from "./finance-documents.ts"

describe("finance receipt delete", () => {
  it("drops only the chosen receipt from the book", () => {
    const rows = [
      { id: "keep", gross: 12.17 },
      { id: "gone", gross: 46.41 },
      { id: "also-keep", gross: 46.41 },
    ]
    assert.deepEqual(
      dropReceipt(rows, "gone").map((row) => row.id),
      ["keep", "also-keep"],
    )
  })

  it("finds a split receipt by the file id and drops every part of that file", () => {
    const rows = [
      { id: "keep", gross: 12.17 },
      { id: "file-1:broetli", gross: 10 },
      { id: "file-1:printen", gross: 36.41 },
    ]
    assert.equal(receiptDeleteId("file-1:printen"), "file-1")
    assert.deepEqual(
      dropReceiptFile(rows, "file-1:printen").map((row) => row.id),
      ["keep"],
    )
    assert.deepEqual(
      dropReceiptFile(rows, "file-1").map((row) => row.id),
      ["keep"],
    )
  })

  it("drops the repeated copy of the same receipt document", () => {
    const rows = [
      { id: "keep", date: "2026-11-02", seller: "DHL", category: "versand", gross: 12.17, fileName: "other.pdf", invoiceNumber: "" },
      { id: "shown", date: "2026-11-27", seller: "DHL", category: "versand", gross: 46.41, fileName: "Rechnung.pdf", invoiceNumber: "" },
      { id: "hidden", date: "2026-11-27", seller: "DHL", category: "versand", gross: 46.41, fileName: "Rechnung.pdf", invoiceNumber: "" },
      { id: "split-broetli", date: "2026-11-20", seller: "Moss", category: "broetli", gross: 10, fileName: "moss.pdf", invoiceNumber: "23222" },
      { id: "split-printen", date: "2026-11-20", seller: "Moss", category: "printen", gross: 36.41, fileName: "moss.pdf", invoiceNumber: "23222" },
      { id: "other-day", date: "2026-11-28", seller: "DHL", category: "versand", gross: 46.41, fileName: "Rechnung.pdf", invoiceNumber: "" },
    ]
    assert.deepEqual(
      dropReceiptDocument(rows, "shown").map((row) => row.id),
      ["keep", "split-broetli", "split-printen", "other-day"],
    )
    assert.deepEqual(
      dropReceiptDocument(rows, "split-printen").map((row) => row.id),
      ["keep", "shown", "hidden", "other-day"],
    )
  })

  it("deletes one receipt without reloading Finanzbericht or asking Amazon again", () => {
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const deleteAction = actions.slice(actions.indexOf("export async function deleteFinanceReceipt"), actions.indexOf("export async function attachFinanceAuszugReceipt"))
    const deleteButton = receipts.slice(receipts.indexOf("function DeleteReceipt"), receipts.indexOf("function ReceiptQueue"))

    assert.match(deleteAction, /deleteReceipt\(id\)/)
    assert.equal(deleteAction.includes("revalidatePath"), false)
    assert.equal(deleteAction.includes("loadAmazonSpOrders"), false)
    assert.match(deleteButton, /deleteFinanceReceipt/)
    assert.match(deleteButton, /saved\.ok/)
    assert.match(deleteButton, /saved\.error/)
    assert.match(deleteButton, /onDeleted/)
    assert.match(deleteButton, /catch/)
    assert.match(deleteButton, /Обновите страницу/)
    assert.equal(deleteButton.includes("router.refresh"), false)
    assert.match(receipts, /onDeleted/)
    assert.match(receipts, /dropVisibleReceipt/)
    assert.match(receipts, /gone/)
    const store = readFileSync(new URL("./receipt-store.ts", import.meta.url), "utf8")
    assert.match(store, /receiptDeleteId/)
    assert.match(store, /dropReceiptDocument/)
    assert.match(store, /deleteReceiptFile/)
    assert.match(store, /readStoredText/)
    assert.match(store, /const after = await listReceipts\(\)/)
    assert.equal(store.includes('error: "Чек не найден."'), false)
    assert.equal(store.includes("readDataText"), false)
    assert.match(page, /readSavedAmazonOrders/)
    assert.equal(page.includes("loadAmazonSpOrders"), false)
  })
})
