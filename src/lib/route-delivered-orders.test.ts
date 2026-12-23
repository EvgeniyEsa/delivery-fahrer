import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { deliveredOrdersMissingFromRoute } from "./route-delivered-orders.ts"

const delivered = [
  { id: "planned-b2c", deliveryDate: "2026-12-19", status: "delivered" },
  { id: "extra-b2c", deliveryDate: "2026-12-19", status: "delivered" },
  { id: "extra-b2b", deliveryDate: "2026-12-19", status: "delivered" },
  { id: "no-date", deliveryDate: null, status: "delivered" },
  { id: "skipped-extra", deliveryDate: "2026-12-19", status: "delivered" },
]

describe("deliveredOrdersMissingFromRoute", () => {
  it("returns an extra B2C order that was delivered after the plan was saved", () => {
    const missing = deliveredOrdersMissingFromRoute(
      delivered,
      new Set(["planned-b2c"]),
      new Set(["skipped-extra"]),
    )
    assert.deepEqual(
      missing.map((order) => order.id),
      ["extra-b2c", "extra-b2b"],
    )
  })

  it("does not return an order that is already on the route", () => {
    const missing = deliveredOrdersMissingFromRoute(delivered, new Set(["extra-b2c", "planned-b2c"]), new Set())
    assert.equal(missing.some((order) => order.id === "extra-b2c"), false)
  })

  it("does not return a skipped or cancelled extra order", () => {
    const missing = deliveredOrdersMissingFromRoute(delivered, new Set(), new Set(["skipped-extra", "extra-b2b"]))
    assert.equal(missing.some((order) => order.id === "skipped-extra" || order.id === "extra-b2b"), false)
  })

  it("does not return a delivered order without a delivery date", () => {
    const missing = deliveredOrdersMissingFromRoute(delivered, new Set(), new Set())
    assert.equal(missing.some((order) => order.id === "no-date"), false)
  })

  it("returns the same extra order when the route is opened again", () => {
    const shown = new Set(["planned-b2c"])
    const first = deliveredOrdersMissingFromRoute(delivered, shown, new Set(["skipped-extra"]))
    const second = deliveredOrdersMissingFromRoute(delivered, shown, new Set(["skipped-extra"]))
    assert.deepEqual(first, second)
  })
})
