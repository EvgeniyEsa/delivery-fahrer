import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { portalEggUnitPrice } from "./portal-egg-price.ts"

const invoices = readFileSync(new URL("./invoices.ts", import.meta.url), "utf8")
const portals = readFileSync(new URL("./b2b-portals.ts", import.meta.url), "utf8")

function dataFile(name: string) {
  const inside = join(process.cwd(), "data", name)
  if (existsSync(inside)) return inside
  return join(process.cwd(), "..", "data", name)
}

function catalogRolls() {
  const catalog = JSON.parse(readFileSync(dataFile("products.json"), "utf8")) as {
    name: string
    sku: string
    price: number | null
    vendor: string
  }[]
  return catalog
    .filter((product) => product.vendor === "Heidbüchel" || product.vendor === "Moss" || product.vendor === "Kockartz")
    .map((product) => ({
      name: product.name.trim(),
      sku: product.sku.trim(),
      price: product.price,
    }))
    .sort((left, right) => left.sku.localeCompare(right.sku) || left.name.localeCompare(right.name, "de"))
}

function pricedLine(products: { name: string; sku: string; price: number | null }[], name: string, article: string) {
  const used = new Set<number>()
  const index = products.findIndex((product, productIndex) => {
    if (used.has(productIndex)) return false
    return product.name === name && product.sku === article
  })
  const eggPrice = portalEggUnitPrice(name)
  const named =
    index === -1 && eggPrice == null
      ? products.findIndex((product) => product.name === name.replace(/\s+geschnitten$/i, "").trim())
      : index
  const fallback =
    named === -1 && eggPrice == null
      ? products.findIndex((product, productIndex) => !used.has(productIndex) && product.sku === article)
      : named
  if (fallback !== -1) used.add(fallback)
  const matched = fallback === -1 ? null : products[fallback]
  const base = eggPrice ?? matched?.price ?? null
  if (base == null || eggPrice != null) return base
  return /\bgeschnitten\b/i.test(name) ? Math.round((base + 0.5) * 100) / 100 : base
}

describe("subscription egg price", () => {
  it("prices Weisse Eier at 45 cents from the invoice list, not the bagel price", () => {
    assert.match(invoices, /"weisse eier": 0\.45/)
    assert.equal(portalEggUnitPrice("Weisse Eier"), 0.45)
    assert.equal(portalEggUnitPrice(" weisse eier "), 0.45)
    assert.notEqual(portalEggUnitPrice("Weisse Eier"), 1.3)
    assert.match(portals, /portalEggUnitPrice/)
    assert.match(portals, /named === -1 && eggPrice == null/)
    assert.match(portals, /unitPrice: eggPrice \?\? slicedBreadPrice\(matched\?\.price \?\? null, line\.name\)/)
    const products = catalogRolls()
    const bagel = products.find((product) => product.name === "Bio Bagels")
    assert.equal(bagel?.price, 1.3)
    assert.equal(pricedLine(products, "Weisse Eier", ""), 0.45)
    assert.notEqual(pricedLine(products, "Weisse Eier", ""), 1.3)
  })

  it("keeps the egg price after a skip, a reopen, an empty article, and for the brown eggs too", () => {
    assert.equal(portalEggUnitPrice("Braune Eier"), 0.45)
    assert.equal(portalEggUnitPrice("Bio Eier 10er"), null)
    assert.equal(portalEggUnitPrice("Brötchen"), null)
    assert.equal(portalEggUnitPrice(""), null)
    assert.match(invoices, /"braune eier": 0\.45/)
    const products = catalogRolls()
    assert.equal(pricedLine(products, "Braune Eier", ""), 0.45)
    assert.equal(pricedLine(products, "Brötchen", "H1"), 0.5)
    assert.equal(pricedLine(products, "SPK 500g", "H145"), 2.95)
    assert.equal(pricedLine(products, "Oberländer 1000g geschnitten", ""), 4.8)
    assert.notEqual(pricedLine(products, "Oberländer 1000g geschnitten", ""), 1.3)
  })
})

