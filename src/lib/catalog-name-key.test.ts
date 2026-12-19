import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { catalogLookupKeys, catalogNameKey, namedCatalogBakery } from "./catalog-name-key.ts"

describe("catalog name key", () => {
  it("matches sliced Oberländer to the Heidbüchel catalog loaf", () => {
    assert.equal(catalogNameKey("Oberländer 500g geschnitten"), "oberlaender 500g")
    assert.equal(catalogNameKey("Oberländer 500g"), "oberlaender 500g")
    assert.equal(catalogNameKey("halbes Oberländer geschnitten"), "oberlaender 500g")
  })

  it("looks up Vollkornbrot geschnitten by the full catalog name", () => {
    assert.deepEqual(catalogLookupKeys("Vollkornbrot geschnitten"), [
      "vollkornbrot geschnitten",
      "vollkornbrot",
    ])
  })

  it("keeps a B2C roll and a B2B loaf on their own catalog names", () => {
    assert.equal(catalogNameKey("Dinkelbrötchen"), "dinkelbroetchen")
    assert.equal(catalogNameKey("Hörnchen"), "hoernchen")
    assert.equal(catalogNameKey("Landbrot"), "landbrot")
  })

  it("keeps Süße Weck mit Rosinen at Heidbüchel", () => {
    assert.equal(namedCatalogBakery("Süße Weck mit Rosinen"), "Heidbüchel")
  })

  it("keeps a bakery pickup name unchanged", () => {
    assert.equal(catalogNameKey("Kockartz"), "kockartz")
  })

  it("is the name used when the route looks up a bakery", () => {
    const photos = readFileSync(new URL("./product-photos.ts", import.meta.url), "utf8")
    const stops = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
    assert.match(photos, /catalogLookupKeys/)
    assert.doesNotMatch(stops, /portalVendor\(subscriber\.id\) \?\? "Kockartz"/)
    assert.doesNotMatch(stops, /portalVendor\(subscriberId\) \?\? "Kockartz"/)
  })
})
