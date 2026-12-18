import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { groupDragIds, moveGroup } from "./route-group.ts"

const route = ["a", "b", "kockartz", "hotel", "c"]

describe("group route move", () => {
  it("moves a bakery pickup and two customers up together in their current order", () => {
    assert.deepEqual(moveGroup(route, ["hotel", "kockartz", "c"], "a"), ["kockartz", "hotel", "c", "a", "b"])
  })

  it("moves one stop when nothing else is chosen", () => {
    assert.deepEqual(moveGroup(route, ["c"], "b"), ["a", "c", "b", "kockartz", "hotel"])
  })

  it("does nothing when the drop lands on one of the chosen stops", () => {
    assert.deepEqual(moveGroup(route, ["kockartz", "hotel"], "hotel"), route)
  })

  it("puts the chosen stops at the end and leaves them there on a second drop", () => {
    const moved = moveGroup(route, ["kockartz", "hotel"], null)
    assert.deepEqual(moved, ["a", "b", "c", "kockartz", "hotel"])
    assert.deepEqual(moveGroup(moved, ["kockartz", "hotel"], null), moved)
  })

  it("ignores a stop that is not on the route", () => {
    assert.deepEqual(moveGroup(route, ["missing", "b"], "c"), ["a", "kockartz", "hotel", "b", "c"])
  })

  it("leaves the route when the choice or the target is empty", () => {
    assert.deepEqual(moveGroup(route, [], "a"), route)
    assert.deepEqual(moveGroup(route, ["a"], "missing"), route)
  })

  it("drags the whole choice only when the pulled stop is inside it", () => {
    assert.deepEqual(groupDragIds(["kockartz", "hotel"], "hotel"), ["kockartz", "hotel"])
    assert.deepEqual(groupDragIds(["kockartz", "hotel"], "a"), ["a"])
  })
})
