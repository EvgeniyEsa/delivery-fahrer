import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { ARRIVED_METERS, hasArrived } from "./arrived.ts"

describe("arrival distance", () => {
  it("is 30 meters for every address", () => {
    assert.equal(ARRIVED_METERS, 30)
  })

  it("counts a client at 30 meters as arrived and 31 as not", () => {
    assert.equal(hasArrived(30), true)
    assert.equal(hasArrived(31), false)
  })

  it("counts a bakery at the same 30 meters", () => {
    assert.equal(hasArrived(0), true)
    assert.equal(hasArrived(30), true)
    assert.equal(hasArrived(50), false)
  })
})
