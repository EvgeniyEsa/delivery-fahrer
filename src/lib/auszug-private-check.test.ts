import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugCategory } from "./finance-auszug.ts"

describe("Auszug Privat check", () => {
  it("treats a Privat booking as already marked", () => {
    assert.equal(auszugCategory({ private: true }), "private")
    assert.equal(auszugCategory({ private: false }), "")
    assert.equal(auszugCategory({ betriebsausgabeExpense: true }), "betriebsausgabe")
  })

  it("shows a check beside Privat as soon as that category is chosen", () => {
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /AuszugCategorySelect id=\{line\.id\} line=\{line\} help/)
    assert.match(select, /data-auszug-private-check/)
    assert.match(select, /value === "private"/)
    assert.match(select, /✓/)
    assert.match(select, /chosen \?\? saved/)
    const check = select.slice(select.indexOf("data-auszug-private-check") - 80, select.indexOf("data-auszug-private-check") + 180)
    assert.equal(check.includes("betriebsausgabe"), false)
    assert.equal(check.includes("investment"), false)
  })

  it("keeps the Privat check off an unmarked line", () => {
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    const checkAt = select.indexOf("data-auszug-private-check")
    const privateAt = select.indexOf('value === "private"')
    assert.equal(privateAt > 0 && checkAt > privateAt, true)
    assert.match(select, /value === "private" \?/)
  })
})
