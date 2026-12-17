import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  isImportedShopifyClient,
  planShopifyImport,
  uniqueShopifyBuyers,
  type ShopifyBuyer,
} from "./shopify-clients.ts"

function buyer(email: string, name = "", phone = ""): ShopifyBuyer {
  return { email, name, phone, address: "Markt 1, 52062 Aachen", latitude: null, longitude: null }
}

describe("Shopify client import", () => {
  it("keeps one buyer per email and the first, newest order", () => {
    const buyers = uniqueShopifyBuyers([
      buyer("A@Example.de", "Anna Berg"),
      buyer("a@example.de", "Other"),
      buyer("b@example.de", "Ben Kurz"),
    ])
    assert.equal(buyers.length, 2)
    assert.equal(buyers[0]?.name, "Anna Berg")
  })

  it("does not add a buyer who is already stored by email, phone, or full name", () => {
    const plan = planShopifyImport(
      [
        { name: "Anna Berg", email: "anna@example.de", phone: "" },
        { name: "Ben Kurz", email: "", phone: "+49 176 12345678" },
        { name: "Clara Sommer", email: "", phone: "" },
        { name: "Hoffmann", email: "", phone: "" },
      ],
      [
        buyer("anna@example.de", "Anna Berg"),
        buyer("ben@example.de", "Ben", "017612345678"),
        buyer("clara@example.de", "Clara Sommer"),
        buyer("hoffmann@example.de", "Hoffmann"),
        buyer("neu@example.de", "Neu Kunde"),
        buyer("ann@example.de", "Ann"),
      ],
    )
    assert.equal(plan.already, 4)
    assert.deepEqual(plan.adding.map((client) => client.email), ["neu@example.de", "ann@example.de"])
  })

  it("adds a same phone when the stored client already has a different email", () => {
    const plan = planShopifyImport(
      [{ name: "Ben Kurz", email: "other@example.de", phone: "017612345678" }],
      [buyer("ben@example.de", "Ben Kurz", "+49 176 12345678")],
    )
    assert.equal(plan.already, 0)
    assert.equal(plan.adding.length, 1)
  })

  it("treats an ambiguous phone as already stored", () => {
    const plan = planShopifyImport(
      [
        { name: "Ben Kurz", email: "", phone: "017612345678" },
        { name: "Ben K.", email: "", phone: "+4917612345678" },
      ],
      [buyer("ben@example.de", "Ben Kurz", "17612345678")],
    )
    assert.equal(plan.already, 1)
    assert.equal(plan.adding.length, 0)
  })

  it("marks only empty Shopify imports, not a cabinet that later got goods", () => {
    assert.equal(
      isImportedShopifyClient({ comment: "Shopify", products: [], deliveryDates: [] }),
      true,
    )
    assert.equal(
      isImportedShopifyClient({
        comment: "Shopify",
        products: [{ name: "Brötchen" }],
        deliveryDates: [],
      }),
      false,
    )
    assert.equal(
      isImportedShopifyClient({ comment: "", products: [], deliveryDates: [] }),
      false,
    )
  })
})
