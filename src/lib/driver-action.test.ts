import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { ARRIVED_METERS, buttonAfterCollection, customerStopButton, stopButton } from "./driver-action.ts"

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

  it("keeps the default arrival circle at 40 meters", () => {
    assert.equal(ARRIVED_METERS, 40)
  })

  it("shows Bestätigen inside 40 meters and Go outside it", () => {
    const first = { driving: true, collected: true, photographed: true }
    assert.equal(stopButton({ ...first, meters: 39 }), "confirm")
    assert.equal(stopButton({ ...first, meters: 40 }), "confirm")
    assert.equal(stopButton({ ...first, meters: 41 }), "go")
    assert.equal(stopButton({ ...first, meters: 40, radius: 50 }), "confirm")
    assert.equal(stopButton({ ...first, meters: 41, radius: 30 }), "go")
    assert.equal(stopButton({ ...first, meters: 40, radius: 50, located: false }), "go")
    assert.equal(stopButton({ ...first, meters: null, radius: 50 }), "go")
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

  it("shows Go after every item at a customer stop is collected", () => {
    assert.equal(
      customerStopButton({ driving: true, collected: true, photographed: false, meters: 80 }),
      "go",
    )
    assert.equal(
      customerStopButton({ driving: false, collected: true, photographed: false, meters: null }),
      "go",
    )
  })

  it("lets the driver confirm at the door after collection, and keeps collect before that", () => {
    assert.equal(
      customerStopButton({ driving: true, collected: true, photographed: false, meters: 10 }),
      "confirm",
    )
    assert.equal(
      customerStopButton({ driving: true, collected: false, photographed: false, meters: 10 }),
      "collect",
    )
    assert.equal(
      customerStopButton({ driving: true, collected: false, photographed: false, meters: 80 }),
      "collect",
    )
  })

  it("lets a B2C shop stop and a B2B subscription confirm only inside 40 meters", () => {
    assert.equal(
      customerStopButton({ driving: true, collected: true, photographed: false, meters: 45, radius: 50 }),
      "go",
    )
    assert.equal(
      customerStopButton({ driving: false, collected: true, photographed: true, meters: 40, radius: 40 }),
      "confirm",
    )
    assert.equal(
      customerStopButton({
        driving: true,
        collected: true,
        photographed: false,
        meters: 12,
        radius: 50,
        located: false,
      }),
      "go",
    )
  })
})
