import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { deliveryDayLines, keptEveningVersion } from "./evening-order-lines.ts"

const standing = [{ name: "Dinkelbrötchen", article: "H13", quantity: 1 }]
const saved = [{ name: "Croissant", article: "H9", quantity: 3 }]

describe("order day with no items", () => {
  it("uses the standing order only when that day was never saved", () => {
    assert.deepEqual(deliveryDayLines(undefined, standing), standing)
  })

  it("keeps a saved day empty for a B2B client and a B2C client", () => {
    assert.deepEqual(deliveryDayLines([], standing), [])
    assert.deepEqual(deliveryDayLines([], []), [])
  })

  it("keeps the saved lines when the day has items", () => {
    assert.deepEqual(deliveryDayLines(saved, standing), saved)
  })

  it("reads a dated empty order back as empty and ignores an undated blank", () => {
    assert.deepEqual(keptEveningVersion({ at: "2026-12-18T18:00:00.000Z", lines: [] }), {
      at: "2026-12-18T18:00:00.000Z",
      lines: [],
    })
    assert.equal(keptEveningVersion({ at: null, lines: [] }), null)
    assert.equal(keptEveningVersion({ lines: [] }), null)
  })

  it("lets the month order form save a day with every quantity at zero", () => {
    const form = readFileSync(new URL("../components/month-order-table.tsx", import.meta.url), "utf8")
    const action = readFileSync(new URL("../app/(dashboard)/invoices/actions.ts", import.meta.url), "utf8")
    assert.equal(form.includes("оставьте хотя бы одну позицию"), false)
    assert.equal(action.includes("оставьте хотя бы одну позицию"), false)
    assert.match(action, /allowEmpty:\s*true/)
  })
})
