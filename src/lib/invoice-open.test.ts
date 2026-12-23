import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("invoice number opens the invoice", () => {
  const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")

  it("opens the invoice when its number is pressed in the mailing list", () => {
    assert.match(board, /<InvoiceMailing mailing=\{segmentMailing\} journal=\{segment === "b2b"\} onOpen=\{openInvoice\}/)
    assert.match(board, /onOpen: \(id: string\) => void/)
    assert.match(board, /onClick=\{\(\) => onOpen\(item\.id\)\}/)
    assert.match(board, /aria-label=\{`Открыть счёт \$\{item\.number\}`\}/)
  })

  it("shows the chosen invoice and scrolls it into view", () => {
    assert.match(board, /function openInvoice\(id: string\)/)
    assert.match(board, /setSelected\(id\)/)
    assert.match(board, /setReveal\(\(current\) => current \+ 1\)/)
    assert.match(board, /getElementById\("rechnung"\)/)
    assert.match(board, /scrollIntoView/)
    assert.match(board, /onSelect=\{openInvoice\}/)
  })
})
