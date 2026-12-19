import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { bakeryKeysTaken, requiredPickupKeys } from "./bakery-pickup.ts"
import { driverBakeryLookup, productPhotoLookup, productSkuLookup } from "./product-photos.ts"
import type { CatalogProduct } from "./product-types.ts"

const photo = "https://cdn.example/vollkornbrot.jpg"

const catalog: CatalogProduct[] = [
  {
    id: "vollkornbrot-geschnitten",
    name: "Vollkornbrot geschnitten",
    sku: "",
    price: 2.95,
    cost: null,
    vendor: "Heidbüchel",
    type: "Brot",
    image: photo,
    status: "active",
  },
  {
    id: "dinkel",
    name: "Dinkelbrötchen",
    sku: "H13",
    price: 1,
    cost: null,
    vendor: "Heidbüchel",
    type: "Brötchen",
    image: "https://cdn.example/dinkel.jpg",
    status: "active",
  },
  {
    id: "oberlaender",
    name: "Oberländer 500g",
    sku: "H2",
    price: 3.65,
    cost: null,
    vendor: "Heidbüchel",
    type: "Brot",
    image: "https://cdn.example/oberlaender.jpg",
    status: "active",
  },
  {
    id: "vollkorn-sku",
    name: "Vollkornbrot mit Artikel",
    sku: "H90",
    price: 2.95,
    cost: null,
    vendor: "Heidbüchel",
    type: "Brot",
    image: "https://cdn.example/vollkorn-sku.jpg",
    status: "active",
  },
]

describe("Vollkornbrot geschnitten on the driver stop", () => {
  it("finds the Heidbüchel photo by the full product name when the article is empty", () => {
    const lookup = productPhotoLookup(catalog)
    assert.equal(
      lookup({ name: "Vollkornbrot geschnitten", article: "", vendor: "" }),
      photo,
    )
    assert.equal(driverBakeryLookup(catalog)({ name: "Vollkornbrot geschnitten", article: "" }, ""), "Heidbüchel")
  })

  it("finds the photo by article when the order line has one", () => {
    const lookup = productPhotoLookup(catalog)
    assert.equal(
      lookup({ name: "другое имя", article: "H90", vendor: "" }),
      "https://cdn.example/vollkorn-sku.jpg",
    )
    assert.equal(productSkuLookup(catalog)({ name: "Vollkornbrot mit Artikel", article: "" }), "H90")
    assert.equal(
      driverBakeryLookup(catalog)({ name: "Vollkornbrot mit Artikel", article: "H90" }, ""),
      "Heidbüchel",
    )
  })

  it("keeps the sliced loaf required before Ware abgeholt turns ready", () => {
    const bakery = driverBakeryLookup(catalog)({ name: "Vollkornbrot geschnitten", article: "" }, "")
    const items = [
      { name: "Dinkelbrötchen", bakery: "Heidbüchel", article: "H13" },
      { name: "Vollkornbrot geschnitten", bakery, article: "" },
    ]
    const keys = requiredPickupKeys(items, "")
    const loaf = keys.find((key) => key.includes("Vollkornbrot geschnitten"))
    assert.equal(bakery, "Heidbüchel")
    assert.ok(loaf)
    assert.equal(bakeryKeysTaken(keys, "Heidbüchel", [keys[0]]), false)
    assert.equal(bakeryKeysTaken(keys, "Heidbüchel", keys), true)
  })

  it("still finds the sliced Oberländer loaf through the known alias", () => {
    const lookup = productPhotoLookup(catalog)
    assert.equal(
      lookup({ name: "Oberländer 500g geschnitten", article: "", vendor: "Heidbüchel" }),
      "https://cdn.example/oberlaender.jpg",
    )
  })
})
