import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { pinnedAfterDrop, pinnedAfterSave } from "./route-moved.ts"

describe("blue route marks", () => {
  it("clears every moved card when the route is saved", () => {
    assert.deepEqual(pinnedAfterSave(), [])
  })

  it("keeps the other moved cards when one stop leaves the route", () => {
    assert.deepEqual(pinnedAfterDrop(["a", "b"], "a"), ["b"])
    assert.deepEqual(pinnedAfterDrop(["a"], "missing"), ["a"])
  })

  it("does not treat an empty save as still highlighted", () => {
    assert.equal(pinnedAfterSave().includes("stop-1"), false)
  })
})
