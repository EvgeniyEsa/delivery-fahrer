import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { shiftEndClears, shiftEndKeeps } from "./tour-device.ts"

describe("end of shift cache", () => {
  it("clears the tour screen, delivery notes, and the service worker cache", () => {
    assert.equal(shiftEndClears("local", "tour-deliveries:2026-12-16"), true)
    assert.equal(shiftEndClears("local", "tour-picks:2026-12-16"), true)
    assert.equal(shiftEndClears("local", "collected-goods:2026-12-16"), true)
    assert.equal(shiftEndClears("local", "driver-corrections:2026-12-16"), true)
    assert.equal(shiftEndClears("local", "driver-screen:2026-12-16"), true)
    assert.equal(shiftEndClears("local", "driver-scroll:2026-12-16"), true)
    assert.equal(shiftEndClears("local", "printen-warehouse-taken"), true)
    assert.equal(shiftEndClears("session", "tour-leg:2026-12-16"), true)
    assert.equal(shiftEndClears("session", "driver-hold"), true)
    assert.equal(shiftEndClears("session", "driver-screen-day"), true)
    assert.equal(shiftEndClears("indexeddb", "driver-tour"), true)
    assert.equal(shiftEndClears("local", "tour-acked:2026-12-16"), true)
    assert.equal(shiftEndClears("local", "tour-radius:2026-12-16"), true)
    assert.equal(shiftEndClears("cache", "driver-tour-v41"), true)
    assert.equal(shiftEndClears("cache", "driver-tour-v40"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v39"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v38"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v37"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v36"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v35"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v34"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v33"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v32"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v25"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v13"), false)
    assert.equal(shiftEndClears("cache", "driver-tour-v8"), false)
  })

  it("keeps the odometer photo and the day close record", () => {
    assert.equal(shiftEndKeeps("driver-fuel"), true)
    assert.equal(shiftEndKeeps("driver-day-settle"), true)
    assert.equal(shiftEndClears("indexeddb", "driver-fuel"), false)
    assert.equal(shiftEndClears("local", "driver-day-settled:2026-12-16"), false)
  })

  it("never clears driver earnings or delivery statistics", () => {
    const stats = ["driver-pay.json", "driver-days.json", "driver-day-settle", "driver-day-settled:2026-12-16"]
    for (const key of stats) {
      assert.equal(shiftEndKeeps(key), true)
      assert.equal(shiftEndClears("local", key), false)
      assert.equal(shiftEndClears("session", key), false)
      assert.equal(shiftEndClears("indexeddb", key), false)
      assert.equal(shiftEndClears("cache", key), false)
    }
  })

  it("does not clear an unrelated key", () => {
    assert.equal(shiftEndClears("local", "something-else"), false)
  })
})
