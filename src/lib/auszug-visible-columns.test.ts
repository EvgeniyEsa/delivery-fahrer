import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("Auszug visible columns", () => {
  it("keeps amount, category and check on screen with the purpose text", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const table = inbox.slice(inbox.indexOf("function AuszugTable"), inbox.indexOf("function AuszugRow"))
    const row = inbox.slice(inbox.indexOf("function AuszugRow"), inbox.indexOf("function AuszugPaperclip"))
    assert.equal(table.includes("table-fixed"), false)
    assert.match(table, /w-full/)
    assert.equal(table.includes("w-max"), false)
    assert.equal(table.includes("min-w-[52rem]"), false)
    assert.equal(table.includes("<colgroup>"), false)
    assert.match(table, />Сумма</)
    assert.match(table, />Категория</)
    assert.match(table, />Чек</)
    assert.match(table, /sticky left-0/)
    assert.match(table, /sticky right-0/)
    assert.match(row, /data-auszug-purpose/)
    assert.match(row, /break-words/)
    assert.match(row, /w-full/)
    assert.match(row, /formatPrice\(line\.signed\)/)
    assert.match(row, /whitespace-nowrap/)
    assert.match(row, /data-auszug-category-cell/)
    assert.match(row, /min-w-40/)
    assert.match(row, /auszugShownPurpose/)
  })
})
