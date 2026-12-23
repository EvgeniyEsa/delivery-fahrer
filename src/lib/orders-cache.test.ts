import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { ordersCacheFresh, shopifySyncDue } from "./orders-cache.ts"

const orders = readFileSync(new URL("./orders.ts", import.meta.url), "utf8")

describe("orders cache", () => {
  it("keeps a fresh order list and asks Shopify again only after a minute", () => {
    assert.equal(ordersCacheFresh(1_000, 1_000 + 30_000, 60_000), true)
    assert.equal(ordersCacheFresh(1_000, 1_000 + 60_000, 60_000), false)
    assert.equal(ordersCacheFresh(null, 5_000, 60_000), false)
    assert.equal(shopifySyncDue(null, 5_000, 60_000), true)
    assert.equal(shopifySyncDue(1_000, 1_000 + 10_000, 60_000), false)
    assert.equal(shopifySyncDue(1_000, 1_000 + 60_000, 60_000), true)
  })

  it("reads the clock only after the request starts, so /orders can prerender", () => {
    const syncFn = orders.slice(
      orders.indexOf("function syncNewShopifyOrders"),
      orders.indexOf("export async function listPlannableOrders"),
    )
    const listFn = orders.slice(
      orders.indexOf("export async function listStoredOrders"),
      orders.indexOf("async function loadStoredOrders"),
    )
    assert.match(orders, /async function runtimeNow/)
    assert.match(orders, /await connection\(\)/)
    assert.equal(syncFn.indexOf("runtimeNow") < syncFn.indexOf("shopifySyncDue"), true)
    assert.equal(listFn.indexOf("runtimeNow") < listFn.indexOf("ordersCacheFresh"), true)
    assert.doesNotMatch(syncFn, /shopifySyncDue\([^)]*Date\.now\(\)/)
    assert.doesNotMatch(listFn, /ordersCacheFresh\([^)]*Date\.now\(\)/)
  })
})
