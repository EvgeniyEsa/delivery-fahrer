import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { pauseGuideDays } from "./pause-guide.ts"

describe("pause date guide", () => {
  it("points at the first and last selectable day of the month", () => {
    const cells = ["2026-12-01", "2026-12-02", "2026-12-31"]
    assert.deepEqual(pauseGuideDays(cells, "2026-12-01", "2026-12-31"), ["2026-12-01", "2026-12-31"])
  })

  it("skips days outside the allowed range and empty cells", () => {
    const cells = [null, "2026-12-01", "2026-12-16", "2026-12-20", "2027-01-01"]
    assert.deepEqual(pauseGuideDays(cells, "2026-12-16", "2026-12-31"), ["2026-12-16", "2026-12-20"])
  })

  it("stays quiet when fewer than two days can be tapped", () => {
    assert.deepEqual(pauseGuideDays(["2026-12-16"], "2026-12-16", "2026-12-16"), [])
    assert.deepEqual(pauseGuideDays([null], "2026-12-01", "2026-12-31"), [])
  })
})
