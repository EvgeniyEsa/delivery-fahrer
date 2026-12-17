import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { summaryStaysOpen } from "./driver-summary.ts"

describe("day summary stays until the driver closes it", () => {
  it("holds today's result and still sends other days", () => {
    assert.equal(summaryStaysOpen("2026-12-17", "2026-12-17"), true)
    assert.equal(summaryStaysOpen("2026-12-17", "2026-12-16"), false)
    assert.equal(summaryStaysOpen("", "2026-12-17"), false)
  })
})
