import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { breadMergeKey, slicedBreadPrice } from "./bread-slice-price.ts"

const form = readFileSync(new URL("../components/b2b-order-form.tsx", import.meta.url), "utf8")
const portals = readFileSync(new URL("./b2b-portals.ts", import.meta.url), "utf8")
const driver = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")

describe("sliced bread price", () => {
  it("adds 50 cents when the customer chooses geschnitten", () => {
    assert.equal(slicedBreadPrice(4.3, "Oberländer 1000g geschnitten"), 4.8)
    assert.equal(slicedBreadPrice(4.3, "Oberländer 1000g"), 4.3)
    assert.equal(slicedBreadPrice(2.95, "SPK 500g geschnitten"), 3.45)
    assert.equal(slicedBreadPrice(2.95, "SPK 500g"), 2.95)
    assert.equal(slicedBreadPrice(null, "Oberländer 1000g geschnitten"), null)
  })

  it("keeps the catalog price for ungeschnitten after a reopen and an empty name", () => {
    assert.equal(slicedBreadPrice(4.3, "Oberländer 1000g ungeschnitten"), 4.3)
    assert.equal(slicedBreadPrice(0.5, "Brötchen"), 0.5)
    assert.equal(slicedBreadPrice(4.3, ""), 4.3)
  })

  it("counts geschnitten and ungeschnitten apart even when the article is the same", () => {
    const sliced = breadMergeKey("Heidbüchel", "H101", "Oberländer 1000g geschnitten")
    const whole = breadMergeKey("Heidbüchel", "H101", "Oberländer 1000g")
    assert.notEqual(sliced, whole)
    assert.equal(breadMergeKey("Heidbüchel", "H101", "Oberländer 1000g geschnitten"), sliced)
  })

  it("uses the slice price on the subscription and keeps the two breads apart for the driver", () => {
    assert.match(form, /slicedBreadPrice/)
    assert.match(portals, /slicedBreadPrice/)
    assert.match(driver, /breadMergeKey/)
    assert.match(driver, /slicedBreadPrice/)
    const actions = readFileSync(new URL("../app/order/[token]/actions.ts", import.meta.url), "utf8")
    assert.match(actions, /roll\.sku === line\.article \|\| !line\.article\.trim\(\)/)
  })
})
