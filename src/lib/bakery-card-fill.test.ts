import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { bakeryCardFill, closedBakeryCardFill, routeCardLateFill } from "./bakery-card-fill.ts"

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

  it("paints a closed card bright yellow when every line is a late order", () => {
    const lines = [
      { name: "Brötchen", addition: true },
      { name: "Croissant", addition: true },
    ]
    assert.equal(routeCardLateFill(lines, true), "#fbbf24")
    assert.equal(routeCardLateFill(lines, false), "")
    assert.equal(routeCardLateFill([{ name: "Trinkgeld", addition: true }, { name: "Brötchen", addition: true }], true), "#fbbf24")
  })

  it("leaves a card without a late line and splits a mixed card", () => {
    assert.equal(routeCardLateFill([{ name: "Brötchen", addition: false }], true), "")
    assert.equal(routeCardLateFill(undefined, true), "")
    assert.equal(routeCardLateFill([], true), "")
    assert.equal(
      routeCardLateFill(
        [
          { name: "Brötchen", addition: false },
          { name: "Croissant", addition: true },
        ],
        true,
        "#fff3c4",
      ),
      "linear-gradient(to right, #fff3c4 50%, #fbbf24 50%)",
    )
  })
})
