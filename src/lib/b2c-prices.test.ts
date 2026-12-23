import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { catalogCustomerPrice } from "./b2c-price.ts"

describe("B2C prices stay one to one with the catalog", () => {
  it("takes the catalog Bruttopreis as the customer unit price", () => {
    assert.equal(catalogCustomerPrice(0.85), 0.85)
    assert.equal(catalogCustomerPrice(0.48), 0.48)
  })

  it("does not add or subtract the baker's 35 percent on the customer price", () => {
    assert.equal(catalogCustomerPrice(0.85), 0.85)
    assert.notEqual(catalogCustomerPrice(0.85), 0.85 * 1.35)
    assert.notEqual(catalogCustomerPrice(0.85), 0.85 * 0.65)
    const portals = readFileSync(new URL("./b2b-portals.ts", import.meta.url), "utf8")
    const prices = readFileSync(new URL("../components/order-prices.tsx", import.meta.url), "utf8")
    const helper = readFileSync(new URL("./b2c-price.ts", import.meta.url), "utf8")
    assert.match(portals, /catalogCustomerPrice\(product\.price\)/)
    assert.match(helper, /35%/)
    assert.doesNotMatch(helper, /1\.35|0\.65|\* 35|\/ 35/)
    assert.match(prices, /line\.unitPrice \* line\.quantity/)
    assert.doesNotMatch(prices, /1\.35|0\.65/)
  })

  it("keeps a missing catalog price empty instead of inventing a marked-up price", () => {
    assert.equal(catalogCustomerPrice(null), null)
  })
})
