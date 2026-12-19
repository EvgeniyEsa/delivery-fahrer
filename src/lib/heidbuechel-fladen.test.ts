import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { requiredPickupKeys } from "./bakery-pickup.ts"
import { bakeryFromArticles } from "./product-article.ts"
import { driverBakeryLookup, productPhotoLookup } from "./product-photos.ts"
import type { CatalogProduct } from "./product-types.ts"

const fladenPhoto = "https://cdn.example/aprikosenfladen.jpg"

function product(partial: Partial<CatalogProduct> & Pick<CatalogProduct, "id" | "name" | "vendor">): CatalogProduct {
  return {
    sku: "",
    price: null,
    cost: null,
    type: "Fladen",
    image: "",
    status: "active",
    ...partial,
  }
}

const catalog: CatalogProduct[] = [
  product({ id: "moss", name: "Aprikosenfladen", vendor: "Moss", sku: "M1392", image: fladenPhoto }),
  product({ id: "kockartz", name: "Aprikosenfladen", vendor: "Kockartz", sku: "K156", image: fladenPhoto }),
  product({ id: "heid", name: "Aprikosenfladen", vendor: "Heidbüchel", sku: "H301", price: 7.2, image: fladenPhoto }),
  product({ id: "nuss", name: "Nußschlingen", vendor: "Heidbüchel", sku: "H503", price: 2.1, type: "Gebäck" }),
  product({ id: "rolls", name: "Brötchen", vendor: "Heidbüchel", sku: "H1", image: "https://cdn.example/broetchen.jpg" }),
]

describe("Aprikosenfladen and Nußschlingen at Heidbüchel", () => {
  it("selects Heidbüchel when the stop articles are Heidbüchel", () => {
    const hint = bakeryFromArticles([{ article: "H1" }, { article: "H132" }, { article: "" }])
    const lookup = driverBakeryLookup(catalog)
    assert.equal(hint, "Heidbüchel")
    assert.equal(lookup({ name: "Aprikosenfladen", article: "" }, hint), "Heidbüchel")
    assert.equal(lookup({ name: "Nußschlingen", article: "" }, hint), "Heidbüchel")
    assert.equal(lookup({ name: "Aprikosenfladen", article: "H301" }, ""), "Heidbüchel")
    assert.equal(lookup({ name: "Nußschlingen", article: "H503" }, ""), "Heidbüchel")
  })

  it("shows the Aprikosenfladen photo and keeps both lines required", () => {
    const hint = "Heidbüchel"
    const bakery = driverBakeryLookup(catalog)
    const photo = productPhotoLookup(catalog)
    const fladenBakery = bakery({ name: "Aprikosenfladen", article: "" }, hint)
    const nussBakery = bakery({ name: "Nußschlingen", article: "" }, hint)
    assert.equal(photo({ name: "Aprikosenfladen", article: "", vendor: fladenBakery }), fladenPhoto)
    assert.equal(photo({ name: "Nußschlingen", article: "", vendor: nussBakery }), "")

    const keys = requiredPickupKeys(
      [
        { name: "Brötchen", bakery: "Heidbüchel", article: "H1" },
        { name: "Aprikosenfladen", bakery: fladenBakery, article: "" },
        { name: "Nußschlingen", bakery: nussBakery, article: "" },
      ],
      "",
    )
    assert.equal(keys.some((key) => key.startsWith("Heidbüchel|") && key.includes("Aprikosenfladen")), true)
    assert.equal(keys.some((key) => key.startsWith("Heidbüchel|") && key.includes("Nußschlingen")), true)
  })
})
