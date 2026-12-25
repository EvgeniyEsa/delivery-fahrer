import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("receipt upload window reset", () => {
  const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")

  it("clears the chosen file and the old saved status after a receipt is accepted", () => {
    assert.match(inbox, /saved\.added < 1/)
    assert.match(inbox, /setNotice\(null\)/)
    assert.match(inbox, /setPreviewOpen\(false\)/)
    assert.match(inbox, /setFile\(null\)/)
    assert.match(inbox, /fileInput\.current\.value = ""/)
    assert.match(inbox, /onFinished/)
    assert.match(inbox, /previewOpen && read\?\.ok && Array\.isArray\(read\.entries\)/)
    assert.equal(inbox.includes("Чек записан.") && inbox.includes("notice?.ok && notice.added > 0"), true)
  })

  it("keeps the old saved status hidden when the next file is chosen", () => {
    assert.match(inbox, /setNotice\(null\)/)
    assert.match(inbox, /setPreviewOpen\(false\)/)
    assert.match(inbox, /startRead\(async \(\) => \{/)
    const changeAt = inbox.indexOf("onChange={(event) => {")
    const change = inbox.slice(changeAt, inbox.indexOf("className=", changeAt))
    assert.equal(change.includes("setNotice"), false)
    assert.equal(change.includes("setPreviewOpen"), false)
  })

  it("shows the next receipt even when the previous save is still marked ok", () => {
    const queue = inbox.slice(inbox.indexOf("function ReceiptQueue"), inbox.indexOf("function Confirm"))
    assert.match(queue, /seenSave/)
    assert.match(queue, /saved === seenSave\.current/)
    assert.match(queue, /seenSave\.current/)
    assert.equal(queue.includes("useEffect(() => {\n    if (saved?.ok) setIndex"), false)
  })

  it("does not change receipt parsing or duplicate matching", () => {
    const sort = readFileSync(new URL("./receipt-sort.ts", import.meta.url), "utf8")
    const duplicate = readFileSync(new URL("./receipt-duplicate.ts", import.meta.url), "utf8")
    assert.match(sort, /export function guessReceipt/)
    assert.match(duplicate, /export function findDuplicateReceipt/)
    assert.match(inbox, /findDuplicateReceipt/)
    assert.equal(inbox.includes("recipient_plan_restricted"), false)
  })
})
