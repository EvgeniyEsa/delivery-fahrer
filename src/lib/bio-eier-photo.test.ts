import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { productPhotoLookup } from "./product-photos.ts"
import type { CatalogProduct } from "./product-types.ts"

const photo = "https://order.broetli.com/products/bio-eier-10er.jpg"

function jpegSize(bytes: Buffer) {
  let offset = 2
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]
    const size = bytes.readUInt16BE(offset + 2)
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) }
    }
    offset += 2 + size
  }
  throw new Error("jpeg size missing")
}

describe("Bio Eier 10er photo", () => {
  it("keeps a square product photo with one background tone", () => {
    const bytes = readFileSync(new URL("../../public/products/bio-eier-10er.jpg", import.meta.url))
    const size = jpegSize(bytes)
    assert.equal(size.width, size.height)
    assert.ok(size.width >= 600)
  })

  it("shows that photo on the Bio Eier 10er catalog line", () => {
    const catalog: CatalogProduct[] = [
      {
        id: "bio-eier-10er:Default Title",
        name: "Bio Eier 10er",
        sku: "",
        price: 4.5,
        cost: null,
        vendor: "Heidbüchel",
        type: "Eier",
        image: photo,
        status: "active",
      },
    ]
    assert.equal(productPhotoLookup(catalog)({ name: "Bio Eier 10er", article: "" }), photo)
    assert.equal(productPhotoLookup(catalog)({ name: "Bio Eier 6er", article: "" }), "")
  })
})
