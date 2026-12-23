import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  mergeShopifyFacts,
  mergeShopifyItems,
  parseShopifyFacts,
  parseShopifyItems,
  storedFactsFor,
  storedItemsFor,
} from "./shopify-facts-store.ts"

const orders = readFileSync(new URL("./orders.ts", import.meta.url), "utf8")
const stops = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
const page = readFileSync(new URL("../app/driver/page.tsx", import.meta.url), "utf8")

describe("Shopify facts fallback", () => {
  it("keeps the last known delivery date when a later Shopify read fails", () => {
    const saved = parseShopifyFacts({
      "11": {
        deliveryDate: "2026-12-23",
        comment: "Hinterhof",
        refunded: false,
        email: "kunde@example.test",
        createdAt: "2026-12-22T10:00:00Z",
      },
    })
    const merged = mergeShopifyFacts(saved, new Map())
    const today = storedFactsFor(merged, ["11"])
    assert.equal(today.get("11")?.deliveryDate, "2026-12-23")
    assert.equal(today.get("11")?.comment, "Hinterhof")
  })

  it("updates a stored fact after Shopify answers again", () => {
    const saved = parseShopifyFacts({
      "11": { deliveryDate: "2026-12-22", comment: "", refunded: false, email: "", createdAt: "" },
    })
    const fresh = new Map([
      ["11", { deliveryDate: "2026-12-23", comment: "Neu", refunded: true, email: "a@example.test", createdAt: "2026-12-22T10:00:00Z" }],
    ])
    const merged = mergeShopifyFacts(saved, fresh)
    assert.equal(merged.get("11")?.deliveryDate, "2026-12-23")
    assert.equal(merged.get("11")?.refunded, true)
  })

  it("ignores a broken facts file and still opens the route", () => {
    assert.equal(parseShopifyFacts(null).size, 0)
    assert.equal(parseShopifyFacts("nope").size, 0)
    assert.equal(parseShopifyFacts({ "11": { deliveryDate: 5 } }).size, 0)
  })

  it("keeps last known Shopify goods for a B2C stop when the shop is unreachable", () => {
    const saved = parseShopifyItems({
      "11": [{ name: "Brötchen", quantity: 4, sku: "B1", amount: 2.4 }],
    })
    const kept = storedItemsFor(saved, ["11", "12"])
    assert.deepEqual(kept.get("11"), [{ name: "Brötchen", quantity: 4, sku: "B1", amount: 2.4 }])
    assert.equal(kept.has("12"), false)
    const merged = mergeShopifyItems(saved, new Map([["12", [{ name: "Printen", quantity: 1, sku: "P1", amount: 3 }]]]))
    assert.equal(merged.get("11")?.[0]?.name, "Brötchen")
    assert.equal(merged.get("12")?.[0]?.name, "Printen")
  })

  it("does not drop a B2B or B2C stop just because Shopify goods are missing", () => {
    assert.equal(parseShopifyItems({ "11": [{ name: "", quantity: 1 }] }).size, 0)
    assert.match(stops, /readStoredShopifyItems/)
    assert.match(stops, /shopify refund/)
    assert.match(stops, /driver items/)
    assert.match(stops, /plannedIds/)
    assert.match(stops, /!order.deliveryDate && plannedIds.has\(order.id\)/)
  })

  it("loads stored orders for the driver even when Shopify returns 401", () => {
    const factsFn = orders.slice(orders.indexOf("async function shopifyFactsFor"), orders.indexOf("async function withDeliveryDates"))
    const loadFn = orders.slice(orders.indexOf("async function loadStoredOrders"), orders.indexOf("function orderRank"))
    const datesFn = orders.slice(orders.indexOf("async function withDeliveryDates"), orders.indexOf("export async function listShopifyOrdersSince"))
    assert.match(factsFn, /getShopifyOrderFacts/)
    assert.match(factsFn, /catch/)
    assert.match(factsFn, /readStoredShopifyFacts/)
    assert.match(factsFn, /writeStoredShopifyFacts/)
    assert.match(loadFn, /shopifyFactsFor/)
    assert.match(datesFn, /shopifyFactsFor/)
    assert.doesNotMatch(loadFn, /throw new Error\([^)]*Shopify request failed/)
    assert.match(page, /caught instanceof Error \? caught.message/)
  })
})
