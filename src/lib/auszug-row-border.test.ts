import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("Auszug row borders", () => {
  it("separates Auszug rows with a white gap and keeps the other table fixes", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const table = inbox.slice(inbox.indexOf("function AuszugTable"), inbox.indexOf("function AuszugRow"))
    const row = inbox.slice(inbox.indexOf("function AuszugRow"), inbox.indexOf("function AuszugPaperclip"))
    assert.match(table, /border-separate/)
    assert.match(table, /border-spacing-y-px/)
    assert.equal(table.includes("border-spacing-y-1"), false)
    assert.match(table, /bg-white/)
    assert.equal(row.includes('className={auszugCategory(line) ? "border-t italic" : "border-t"}'), false)
    assert.equal(table.includes("table-fixed"), false)
    assert.match(table, /w-full/)
    assert.equal(table.includes("w-max"), false)
    assert.match(row, /w-full/)
    assert.match(row, /break-words/)
    assert.match(inbox, /data-auszug-bank-logo/)
    assert.match(table, /summary-zebra/)
    assert.match(row, /data-auszug-bank/)
  })
})
