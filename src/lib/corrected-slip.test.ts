import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { slipCorrectedToZero, zeroedSlipLines } from "./corrected-slip.ts"

const standing = [{ name: "Brötchen", quantity: 4 }]

describe("delivery note corrected to zero", () => {
  it("shows red zeros after a day is cleared", () => {
    const versions = [
      { at: null, lines: standing },
      { at: "2026-08-18T08:00:00.000Z", lines: [] },
    ]
    assert.equal(slipCorrectedToZero(versions), true)
    assert.deepEqual(zeroedSlipLines(versions), [{ name: "Brötchen", quantity: 0 }])
  })

  it("does not invent zeros for a day that was never ordered", () => {
    assert.equal(slipCorrectedToZero([{ at: "2026-08-18T08:00:00.000Z", lines: [] }]), false)
    assert.deepEqual(zeroedSlipLines([{ at: null, lines: [] }]), [])
  })

  it("leaves a day with goods unchanged", () => {
    const versions = [{ at: null, lines: standing }]
    assert.equal(slipCorrectedToZero(versions), false)
    assert.deepEqual(zeroedSlipLines(versions), [])
  })

  it("keeps the cleared day on the client note and paints the zero red", () => {
    const portals = readFileSync(new URL("./b2b-portals.ts", import.meta.url), "utf8")
    const note = readFileSync(new URL("../components/lieferschein-note.tsx", import.meta.url), "utf8")
    const summary = readFileSync(new URL("../components/order-summary.tsx", import.meta.url), "utf8")
    const editor = readFileSync(new URL("../components/office-slip-editor.tsx", import.meta.url), "utf8")
    assert.match(portals, /deliveryDayLines/)
    assert.match(portals, /slipCorrectedToZero/)
    assert.match(note, /text-red-700/)
    assert.match(note, /quantity === 0/)
    assert.match(summary, /billable/)
    assert.match(summary, /text-red-700/)
    assert.match(editor, /красн/)
  })
})
