import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { productSearchKey } from "./product-search.ts"

describe("product search", () => {
  it("finds Nußschlingen when the query is written as Nusschlingen", () => {
    assert.equal(productSearchKey("Nußschlingen"), productSearchKey("Nusschlingen"))
    assert.equal(productSearchKey("Nußschlingen"), productSearchKey("Nussschlingen"))
    assert.equal(productSearchKey("Nußschlingen H503").includes(productSearchKey("Nusschlingen")), true)
    assert.equal(productSearchKey("Straße"), "strasse")
  })

  it("lets the office catalog search use the same folded name", () => {
    const catalog = readFileSync(new URL("../components/product-catalog.tsx", import.meta.url), "utf8")
    assert.match(catalog, /productSearchKey/)
    assert.doesNotMatch(catalog, /toLocaleLowerCase\("ru"\)/)
  })
})
