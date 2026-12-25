import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { financeColumnsClass } from "./finance-expand.ts"

describe("Finanzbericht column width", () => {
  it("keeps the three columns full width instead of collapsing them", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const columns = page.slice(page.indexOf("<FinanceColumns"), page.indexOf("</FinanceColumns>"))
    assert.match(financeColumnsClass(null), /lg:grid-cols-3/)
    assert.equal(financeColumnsClass(null).includes("grid-rows-"), false)
    assert.equal(columns.includes("grid-rows-subgrid"), false)
    assert.equal(columns.includes("row-span-7"), false)
    assert.equal((columns.match(/w-full min-w-0 max-w-full flex-col/g) || []).length, 3)
  })

  it("keeps Auszug purpose text horizontal instead of one letter per line", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const table = inbox.slice(inbox.indexOf("function AuszugTable"), inbox.indexOf("function AuszugRow"))
    const row = inbox.slice(inbox.indexOf("function AuszugRow"), inbox.indexOf("function AuszugPaperclip"))
    assert.equal(table.includes("table-fixed"), false)
    assert.match(table, /w-full/)
    assert.equal(table.includes("min-w-[52rem]"), false)
    assert.equal(table.includes("w-max"), false)
    assert.equal(table.includes("<colgroup>"), false)
    assert.match(table, /sticky left-0/)
    assert.match(table, /sticky right-0/)
    assert.match(row, /break-words/)
    assert.match(row, /data-auszug-purpose/)
    assert.match(row, /formatPrice\(line\.signed\)/)
  })
})
