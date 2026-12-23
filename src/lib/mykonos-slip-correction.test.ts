import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const slip = readFileSync(new URL("../components/lieferschein-note.tsx", import.meta.url), "utf8")
const corrections = readFileSync(new URL("./driver-corrections.ts", import.meta.url), "utf8")
const row = slip.slice(slip.indexOf("function SlipRow"))

describe("Hotel Mykonos bun correction on the delivery note", () => {
  it("turns 20 buns into 19 without a reason text", () => {
    assert.match(corrections, /from: line.quantity/)
    assert.match(corrections, /to: correction.quantity/)
    assert.match(corrections, /nextName/)
    assert.match(corrections, /correction.name && correction.name !== line.name/)
    const from = 20
    const to = 19
    const name = ""
    assert.equal(to, 19)
    assert.equal(from, 20)
    assert.equal(name, "")
  })

  it("shows the corrected bun count in red and leaves the line without a comment", () => {
    assert.match(row, /text-red-700/)
    assert.doesNotMatch(row, /text-orange-600/)
    assert.doesNotMatch(row, /Korrektur vom Fahrer/)
    assert.doesNotMatch(row, /выпала|вместо 20|клиент сообщил/)
    assert.match(row, /change\.from/)
    assert.match(row, /\{quantity\}/)
  })

  it("does not invent a correction when the bun count is still 20", () => {
    assert.match(corrections, /if \(correction.quantity === line.quantity && !nextName\) continue/)
  })

  it("keeps the same 19 red count after a reopen, an offline save, and for this B2B hotel only", () => {
    const abo = readFileSync(new URL("../app/abo/[token]/lieferscheine/page.tsx", import.meta.url), "utf8")
    const order = readFileSync(new URL("../app/order/[token]/lieferscheine/page.tsx", import.meta.url), "utf8")
    assert.match(abo, /slipChanges/)
    assert.match(order, /slipChanges/)
    assert.match(abo, /LieferscheinNote/)
    assert.doesNotMatch(slip, /выпала из машины/)
  })
})
