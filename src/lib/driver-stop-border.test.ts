import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("driver stop borders", () => {
  it("draws a border on open stops and removes it from delivered stops", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")
    const paint = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    assert.match(list, /stop-open border border-black/)
    assert.doesNotMatch(list, /border-\[3px\]|border-2 border-black/)
    assert.match(list, /stop-done opacity-100 border-0/)
    assert.match(list, /bg-\[#ffe08a\]/)
    assert.match(list, /bg-\[#b7e4a4\]/)
    assert.match(list, /bg-\[#ddb07a\]/)
    assert.doesNotMatch(list, /bg-\[#ffcc33\]|bg-\[#7dce62\]|bg-\[#d4893a\]/)
    assert.doesNotMatch(list, /stop-done opacity-100[\s\S]{0,40}border-\[3px\]/)
    assert.match(css, /details\.stop-open \{[\s\S]*border: 1px solid #000/)
    assert.doesNotMatch(css, /details\.stop-open \{[\s\S]*border: [23]px solid #000/)
    assert.match(css, /details\.stop-done \{[\s\S]*background-color: #fbfbfa/)
    assert.match(css, /details\.stop-done \{[\s\S]*color: #a3a3a3/)
    assert.match(css, /details\.stop-done \{[\s\S]*border: 0/)
    assert.match(paint, /classList\.add\("stop-done", "border-0"\)/)
    assert.match(paint, /"stop-open", "border", "border-2", "border-\[3px\]", "border-neutral-900", "border-black"/)
  })
})
