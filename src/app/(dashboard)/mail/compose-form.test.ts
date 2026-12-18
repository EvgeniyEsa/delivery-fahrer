import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("compose fields", () => {
  it("does not show a sample address in the copy fields", () => {
    const source = readFileSync(new URL("./compose-form.tsx", import.meta.url), "utf8")
    assert.equal(source.includes("адрес, адрес"), false)
    assert.match(source, /id="mail-cc"/)
    assert.equal(source.includes("mail-bcc"), false)
    assert.equal(source.includes("Скрытая копия"), false)
  })
})
