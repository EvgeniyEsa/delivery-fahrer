import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { ARRIVED_METERS, buttonAfterCollection, stopButton } from "./driver-action.ts"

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

  it("keeps the arrival circle at 30 meters", () => {
    assert.equal(ARRIVED_METERS, 30)
  })

  it("shows Bestätigen within 30 meters on the first stop instead of Go", () => {
    const first = { driving: true, collected: true, photographed: true }
    assert.equal(stopButton({ ...first, meters: 29 }), "confirm")
    assert.equal(stopButton({ ...first, meters: 30 }), "confirm")
    assert.equal(stopButton({ ...first, meters: 31 }), "go")
  })

  it("shows Ware abgeholt on the first stop until the delivery note photo, even at the door", () => {
    assert.equal(
      stopButton({ driving: true, collected: false, photographed: false, meters: 5 }),
      "collect",
    )
    assert.equal(
      stopButton({ driving: true, collected: false, photographed: false, meters: null }),
      "collect",
    )
  })
})
