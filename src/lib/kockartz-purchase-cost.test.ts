import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { KOCKARTZ_COSTS_BEFORE_2027 } from "./kockartz-costs-before-2027.ts"
import { kockartzPurchaseCost, kockartzUpcomingCost } from "./kockartz-purchase-cost.ts"
import { KOCKARTZ_PRICES_2027, KOCKARTZ_PRICES_FROM } from "./kockartz-prices-2027.ts"

describe("Kockartz purchase prices", () => {
  it("keeps all 70 net prices from the 2 January 2027 letter", () => {
    assert.equal(KOCKARTZ_PRICES_2027.length, 70)
    assert.equal(KOCKARTZ_PRICES_FROM, "2027-01-02")
    assert.equal(new Set(KOCKARTZ_PRICES_2027.map((row) => row.article)).size, 70)
    assert.equal(KOCKARTZ_PRICES_2027.find((row) => row.article === "716")?.price, 2.57)
    assert.equal(KOCKARTZ_PRICES_2027.find((row) => row.article === "55")?.unit, "Stück")
  })

  it("keeps the old purchase price through 1 January 2027", () => {
    const sesam = { sku: "K56", name: "Sesambrötchen", vendor: "Kockartz", cost: 0.49 }
    assert.equal(kockartzPurchaseCost(sesam, "2026-12-31"), 0.49)
    assert.equal(kockartzPurchaseCost(sesam, "2027-01-01"), 0.49)
    assert.equal(kockartzPurchaseCost(sesam, "2027-01-02"), 0.52)
    assert.equal(KOCKARTZ_COSTS_BEFORE_2027.find((row) => row.sku === "K56")?.cost, 0.49)
  })

  it("does not treat the letter article number as the catalog SKU", () => {
    const baguette = { sku: "K10", name: "Baguette à L'ancienne Körner 1/2", vendor: "Kockartz", cost: null }
    assert.equal(kockartzUpcomingCost(baguette), null)
    assert.equal(kockartzPurchaseCost(baguette, "2027-01-02"), null)
    const white400 = { sku: "K152", name: "Weissbrot Kasten 400g", vendor: "Kockartz", cost: null }
    const white800 = { sku: "K11", name: "Weissbrot Kasten 800g", vendor: "Kockartz", cost: 2.21 }
    assert.equal(kockartzPurchaseCost(white400, "2027-01-01"), null)
    assert.equal(kockartzPurchaseCost(white400, "2027-01-02"), 1.78)
    assert.equal(kockartzPurchaseCost(white800, "2026-12-23"), 2.21)
    assert.equal(kockartzPurchaseCost(white800, "2027-01-02"), 2.33)
  })

  it("leaves a stored invoice line unchanged when the later purchase price starts", () => {
    const issued = { name: "Sesambrötchen", quantity: 10, unitNet: 0.9, amount: 9 }
    assert.equal(kockartzPurchaseCost({ sku: "K56", name: "Sesambrötchen", vendor: "Kockartz", cost: 0.49 }, "2027-01-02"), 0.52)
    assert.equal(issued.unitNet, 0.9)
    assert.equal(issued.amount, 9)
  })

  it("matches catalog names that differ only by weight or spelling", () => {
    assert.equal(kockartzUpcomingCost({ sku: "K2", name: "Vollkornbrot Das Feine 400g", vendor: "Kockartz" }), 2.11)
    assert.equal(kockartzUpcomingCost({ sku: "K78", name: "Kräuterprinten 200g", vendor: "Kockartz" }), 2.57)
    assert.equal(kockartzUpcomingCost({ sku: "K8", name: "Baguette à L'ancienne 1/2", vendor: "Kockartz" }), 1.35)
    assert.equal(kockartzUpcomingCost({ sku: "K91", name: "Mandel Spekulatius 200g", vendor: "Kockartz" }), 3.77)
    assert.equal(kockartzUpcomingCost({ sku: "K17", name: "Graubrot Kasten 400g", vendor: "Kockartz" }), 2)
    assert.equal(kockartzUpcomingCost({ sku: "K18", name: "Graubrot Kasten 800g", vendor: "Kockartz" }), 2.52)
    assert.equal(kockartzUpcomingCost({ name: "Graubrot Rund 400g", vendor: "Kockartz" }), 2)
    assert.equal(kockartzUpcomingCost({ sku: "H1", name: "Brötchen", vendor: "Heidbüchel" }), null)
  })
})
