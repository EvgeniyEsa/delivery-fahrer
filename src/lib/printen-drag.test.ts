import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { printenDragStarts } from "./printen-drag.ts"

describe("printen drag", () => {
  it("starts a sort only from the left mouse button", () => {
    assert.equal(printenDragStarts("mouse", 0), true)
    assert.equal(printenDragStarts("mouse", 2), false)
    assert.equal(printenDragStarts("touch"), false)
    assert.equal(printenDragStarts("pen"), false)
  })
})
