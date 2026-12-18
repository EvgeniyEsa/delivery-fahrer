import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { bakeryCardFill, closedBakeryCardFill } from "./bakery-card-fill.ts"

describe("route card bakery fill", () => {
  it("paints two bakeries half yellow and half brown", () => {
    assert.equal(
      bakeryCardFill(["Kockartz", "Heidbüchel"]),
      "linear-gradient(to right, #fff3c4 0% 50%, #e8c9a4 50% 100%)",
    )
  })

  it("paints three bakeries yellow, green, then brown", () => {
    assert.equal(
      bakeryCardFill(["Moss", "Kockartz", "Heidbüchel"]),
      "linear-gradient(to right, #fff3c4 0% 33.333%, #dff3d8 33.333% 66.667%, #e8c9a4 66.667% 100%)",
    )
  })

  it("leaves a single bakery, a pickup, and an empty order to their own color", () => {
    assert.equal(bakeryCardFill(["Heidbüchel"]), "")
    assert.equal(bakeryCardFill(["Kockartz"]), "")
    assert.equal(bakeryCardFill([]), "")
  })

  it("keeps the split only while the card is closed", () => {
    assert.equal(
      closedBakeryCardFill(["Heidbüchel", "Kockartz"], true),
      "linear-gradient(to right, #fff3c4 0% 50%, #e8c9a4 50% 100%)",
    )
    assert.equal(closedBakeryCardFill(["Heidbüchel", "Kockartz"], false), "")
    assert.equal(closedBakeryCardFill(["Moss", "Kockartz", "Heidbüchel"], false), "")
    assert.equal(closedBakeryCardFill(["Heidbüchel"], true), "")
    assert.equal(closedBakeryCardFill([], true), "")
  })
})
