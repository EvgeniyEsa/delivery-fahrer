import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { pauseGuideDays, pauseGuideRange } from "./pause-guide.ts"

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

  it("fills every day from the first tap to the second tap", () => {
    assert.deepEqual(pauseGuideRange("2026-12-23", "2026-12-31"), [
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
    ])
    assert.deepEqual(pauseGuideRange("2026-12-31", "2026-12-23")[0], "2026-12-23")
    assert.deepEqual(pauseGuideRange("2026-12-23", "2026-12-23"), ["2026-12-23"])
    assert.deepEqual(pauseGuideRange("", "2026-12-31"), [])
    assert.deepEqual(pauseGuideRange("2026-12-23", "bad"), [])
  })

  it("shows the whole pause range on the third hint step", () => {
    const calendar = readFileSync(new URL("../components/pause-range-calendar.tsx", import.meta.url), "utf8")
    assert.match(calendar, /pauseGuideRange/)
    assert.match(calendar, /guideStep >= 4/)
    const fill = calendar.slice(calendar.indexOf("guideStep >= 4"), calendar.indexOf("guideStep >= 4") + 220)
    assert.match(fill, /pauseGuideRange\(guideFirst, guideLast\)/)
    assert.equal(calendar.includes("ghost.add(guideLast)"), false)
  })
})
