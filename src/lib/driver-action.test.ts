import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { buttonAfterCollection } from "./driver-action.ts"

describe("button after the goods are collected", () => {
  it("keeps Ware abholen before the goods are marked", () => {
    assert.equal(
      buttonAfterCollection({ driving: false, collected: false, photographed: false }),
      "collect",
    )
  })

  it("keeps Ware ist abgeholt until the delivery note photo is saved", () => {
    assert.equal(
      buttonAfterCollection({ driving: false, collected: true, photographed: false }),
      "collect",
    )
  })

  it("shows Go after the photo and the collection are both done", () => {
    assert.equal(
      buttonAfterCollection({ driving: false, collected: true, photographed: true }),
      "go",
    )
  })

  it("keeps Ware abgeholt on the open stop while the goods are still being collected", () => {
    assert.equal(
      buttonAfterCollection({ driving: true, collected: false, photographed: false }),
      "collect",
    )
  })

  it("keeps Ware abgeholt after the goods are marked until the delivery note photo", () => {
    assert.equal(
      buttonAfterCollection({ driving: true, collected: true, photographed: false }),
      "collect",
    )
  })

  it("shows Go for the stop the driver is already driving to after the delivery note photo", () => {
    assert.equal(
      buttonAfterCollection({ driving: true, collected: false, photographed: true }),
      "go",
    )
  })

  it("does not use a stop index, so the admin order stays untouched", () => {
    assert.equal(buttonAfterCollection.length, 1)
  })
})
