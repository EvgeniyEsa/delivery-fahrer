import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { driveMinutes } from "./driver-pay-math.ts"
import { keptDeliveryTime, nextDriverSpan, spanStamps } from "./driver-time.ts"

const now = Date.parse("2026-12-18T06:00:00.000Z")

describe("driver confirmation time", () => {
  it("keeps the earlier time the driver pressed, not a later server clock", () => {
    const pressed = "2026-12-18T03:51:00.000Z"
    const server = "2026-12-18T05:52:00.000Z"
    assert.equal(keptDeliveryTime(server, pressed, now), pressed)
    assert.equal(keptDeliveryTime(pressed, server, now), pressed)
  })

  it("stores the driver's time when nothing was saved yet", () => {
    const pressed = "2026-12-18T03:51:00.000Z"
    assert.equal(keptDeliveryTime(undefined, pressed, now), pressed)
  })

  it("ignores a time from the future or from another day", () => {
    const saved = "2026-12-18T03:51:00.000Z"
    assert.equal(keptDeliveryTime(saved, "2026-12-18T08:00:00.000Z", now), saved)
    assert.equal(keptDeliveryTime(saved, "2026-12-16T03:51:00.000Z", now), saved)
    assert.equal(keptDeliveryTime(undefined, "not-a-time", now), new Date(now).toISOString())
  })

  it("opens the shift at the driver's first stop and keeps a punctual point", () => {
    const first = nextDriverSpan(null, "2026-12-18T03:51:00.000Z", 1)
    assert.deepEqual(first, {
      start: { at: "2026-12-18T03:51:00.000Z", points: 1, until: "2026-12-18T03:51:00.000Z" },
      addedPoints: 1,
    })
  })

  it("moves the shift earlier when an older stop arrives and does not add a second point", () => {
    const next = nextDriverSpan(
      { at: "2026-12-18T05:52:00.000Z", points: 1, until: "2026-12-18T05:52:00.000Z" },
      "2026-12-18T03:51:00.000Z",
      1,
    )
    assert.equal(next?.start.at, "2026-12-18T03:51:00.000Z")
    assert.equal(next?.start.until, "2026-12-18T05:52:00.000Z")
    assert.equal(next?.addedPoints, 0)
  })

  it("extends the shift when a later stop is saved", () => {
    const next = nextDriverSpan(
      { at: "2026-12-18T03:51:00.000Z", points: 1, until: "2026-12-18T03:51:00.000Z" },
      "2026-12-18T05:28:00.000Z",
      0,
    )
    assert.equal(next?.start.at, "2026-12-18T03:51:00.000Z")
    assert.equal(next?.start.until, "2026-12-18T05:28:00.000Z")
    assert.equal(next?.addedPoints, 0)
  })

  it("gives the punctual point when the earlier stop shows the driver was on time", () => {
    const next = nextDriverSpan(
      { at: "2026-12-18T07:10:00.000Z", points: 0, until: "2026-12-18T07:10:00.000Z" },
      "2026-12-18T03:51:00.000Z",
      1,
    )
    assert.equal(next?.start.points, 1)
    assert.equal(next?.addedPoints, 1)
  })

  it("leaves the shift alone when the same time is saved again", () => {
    const existing = { at: "2026-12-18T03:51:00.000Z", points: 1, until: "2026-12-18T05:28:00.000Z" }
    assert.equal(nextDriverSpan(existing, existing.until, 1), null)
  })

  it("counts the driver's own start in the time on the road", () => {
    const stops = ["2026-12-18T04:51:00.000Z", "2026-12-18T05:28:00.000Z"]
    const withStart = spanStamps(stops, { at: "2026-12-18T03:40:00.000Z", until: "2026-12-18T05:28:00.000Z" })
    assert.equal(driveMinutes(withStart), 108)
    assert.equal(driveMinutes(stops), 37)
  })
})
