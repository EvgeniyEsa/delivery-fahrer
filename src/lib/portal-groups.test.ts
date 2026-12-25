import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { catalogSections, type CatalogProduct } from "./product-types.ts"
import { portalGroupOrder } from "./portal-groups.ts"

function product(partial: Partial<CatalogProduct> & Pick<CatalogProduct, "id" | "name" | "vendor" | "type">): CatalogProduct {
  return {
    sku: "",
    price: 1,
    cost: null,
    image: "",
    status: "active",
    ...partial,
  }
}

describe("Heidbüchel assortment", () => {
  it("puts bio eggs before flowers", () => {
    assert.ok(portalGroupOrder("Eier", "Heidbüchel") < portalGroupOrder("Blumen", "Heidbüchel"))
    assert.ok(portalGroupOrder("Sets", "Heidbüchel") < portalGroupOrder("Eier", "Heidbüchel"))
  })

  it("keeps a ten-pack of bio eggs in the Heidbüchel catalog before the flower section", () => {
    const sections = catalogSections([
      product({ id: "egg", name: "Bio Eier 10er", vendor: "Heidbüchel", type: "Eier", price: 4.5 }),
      product({ id: "bread", name: "Oberländer 500g", vendor: "Heidbüchel", type: "Brot", price: 3.65 }),
      product({ id: "flower", name: "Lilie", vendor: "Heidbüchel", type: "Blumen", price: 19.5 }),
      product({ id: "moss", name: "Brötchen", vendor: "Moss", type: "Brötchen", sku: "M1" }),
    ])
    const heid = sections.find((section) => section.id === "heidbuechel")
    const flowers = sections.findIndex((section) => section.id === "flowers")
    const heidIndex = sections.findIndex((section) => section.id === "heidbuechel")
    assert.equal(heid?.products.some((item) => item.name === "Bio Eier 10er" && item.price === 4.5), true)
    assert.ok(heidIndex >= 0 && flowers > heidIndex)
    assert.equal(sections[flowers]?.products.some((item) => item.name === "Bio Eier 10er"), false)
  })

  it("does not move Moss or Kockartz groups", () => {
    assert.ok(portalGroupOrder("Brot", "Moss") < portalGroupOrder("Kuchen", "Moss"))
    assert.ok(portalGroupOrder("Brötchen", "Kockartz") < portalGroupOrder("Fladen", "Kockartz"))
    assert.ok(portalGroupOrder("Brot", "Kockartz") < portalGroupOrder("Baguette", "Kockartz"))
    assert.ok(portalGroupOrder("Baguette", "Kockartz") < portalGroupOrder("Fladen", "Kockartz"))
  })

  it("keeps Heidbüchel Nußschlingen with the pastries, before eggs and flowers", () => {
    assert.ok(portalGroupOrder("Süß", "Heidbüchel") < portalGroupOrder("Gebäck", "Heidbüchel"))
    assert.ok(portalGroupOrder("Gebäck", "Heidbüchel") < portalGroupOrder("Eier", "Heidbüchel"))
    assert.ok(portalGroupOrder("Gebäck", "Heidbüchel") < portalGroupOrder("Blumen", "Heidbüchel"))
  })
})
