import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { readFileSync } from "node:fs"

import { ARRIVED_METERS, confirmAllowed, goEnabled, hasArrived } from "./arrived.ts"

describe("arrival distance", () => {
  it("keeps the arrival circle at 40 meters", () => {
    assert.equal(ARRIVED_METERS, 40)
  })

  it("counts arrival only inside 40 meters", () => {
    assert.equal(hasArrived(40), true)
    assert.equal(hasArrived(41), false)
    assert.equal(hasArrived(0), true)
  })

  it("allows Bestätigen only when the phone is within 40 meters", () => {
    assert.equal(confirmAllowed({ meters: 40, radius: 40, located: true }), true)
    assert.equal(confirmAllowed({ meters: 41, radius: 40, located: true }), false)
    assert.equal(confirmAllowed({ meters: 2730, radius: 40, located: true }), false)
    assert.equal(confirmAllowed({ meters: null, radius: 40, located: false }), false)
  })

  it("allows confirm only when geolocation places the driver inside 40 meters", () => {
    assert.equal(confirmAllowed({ meters: 20, radius: 40, located: true }), true)
    assert.equal(confirmAllowed({ meters: 40, radius: 40, located: true }), true)
    assert.equal(confirmAllowed({ meters: 41, radius: 50, located: true }), false)
    assert.equal(confirmAllowed({ meters: 10, radius: 50, located: false }), false)
    assert.equal(confirmAllowed({ meters: null, radius: 40, located: true }), false)
    assert.equal(confirmAllowed({ meters: 0, radius: 40, located: false }), false)
  })

  it("tells the driver that Bestätigen opens inside 40 meters", () => {
    const phrases = readFileSync(new URL("./driver-phrases.ts", import.meta.url), "utf8")
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    assert.match(phrases, /Bestätigen geht erst näher als 40 m\./)
    assert.match(phrases, /ближе 40 м/)
    assert.doesNotMatch(phrases, /näher als 30 m/)
    assert.match(goods, /ARRIVED_METERS/)
    assert.doesNotMatch(goods, /radius: 30/)
  })
})
