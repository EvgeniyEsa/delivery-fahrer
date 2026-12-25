import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { register } from "node:module"
import { pathToFileURL } from "node:url"
import { describe, it } from "node:test"

register(
  "data:text/javascript," +
    encodeURIComponent(`
      import { pathToFileURL } from "node:url"
      import { existsSync } from "node:fs"
      import path from "node:path"
      const root = ${JSON.stringify("/Users/kristinaesaulko/Desktop/delivery-manager")}
      export async function resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("@/")) {
          const base = path.join(root, "src", specifier.slice(2))
          for (const candidate of [base, base + ".ts", base + ".tsx", path.join(base, "index.ts")]) {
            if (existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true }
          }
        }
        if ((specifier.startsWith("./") || specifier.startsWith("../")) && !specifier.endsWith(".ts") && !specifier.endsWith(".js") && !specifier.endsWith(".json") && !specifier.endsWith(".mjs")) {
          const parent = context.parentURL ? new URL(".", context.parentURL) : pathToFileURL(root + "/")
          const base = new URL(specifier, parent)
          for (const ext of [".ts", ".tsx", ".js"]) {
            const candidate = new URL(base.href + ext)
            if (existsSync(candidate)) return { url: candidate.href, shortCircuit: true }
          }
        }
        return nextResolve(specifier, context)
      }
    `),
  pathToFileURL("./"),
)

const portals = readFileSync(new URL("./b2b-portals.ts", import.meta.url), "utf8")
const groups = readFileSync(new URL("./portal-groups.ts", import.meta.url), "utf8")
const orderPage = readFileSync(new URL("../app/order/[token]/page.tsx", import.meta.url), "utf8")
const aboPage = readFileSync(new URL("../app/abo/[token]/page.tsx", import.meta.url), "utf8")
const form = readFileSync(new URL("../components/b2b-order-form.tsx", import.meta.url), "utf8")

const BAGUETTES = [
  { name: "Baguette à L'ancienne", sku: "K222", price: 2.95 },
  { name: "Baguette à L'ancienne 1/2", sku: "K8", price: 1.95 },
  { name: "Baguette à L'ancienne Körner", sku: "K9", price: 3 },
  { name: "Baguette à L'ancienne Körner 1/2", sku: "K10", price: 2.2 },
  { name: "Pain Paillasse dunkel", sku: "K97", price: 3 },
  { name: "Pain Paillasse hell", sku: "K_106", price: 3 },
]

function loadEnv() {
  const text = readFileSync(new URL("../../.env.local", import.meta.url), "utf8")
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue
    const index = line.indexOf("=")
    const key = line.slice(0, index)
    if (process.env[key]) continue
    process.env[key] = line.slice(index + 1)
  }
}

describe("portal baguettes", () => {
  it("keeps Baguette in the Kockartz portal groups", () => {
    assert.match(portals, /const KOCKARTZ_GROUPS = \["Brötchen", "Croissant", "Brot", "Baguette", "Fladen"\]/)
    assert.match(groups, /const KOCKARTZ_GROUPS = \["Brötchen", "Croissant", "Brot", "Baguette", "Fladen"\]/)
    assert.match(portals, /group !== "Brot" && product.status !== "active"/)
    assert.match(portals, /!group \|\| !sku \|\| isSet\(product\)/)
  })

  it("loads the same catalog rolls on the B2B order page and the B2C subscription page", () => {
    assert.match(orderPage, /catalogRolls\(portal\.subscriberId\)/)
    assert.match(aboPage, /catalogRolls\(\)/)
    assert.match(form, /rolls\.filter\(\(roll\) => roll\.bakery === bakery\)/)
    assert.match(form, /\{roll\.group\}/)
  })

  it("shows all six active Kockartz baguettes with the catalog prices", async () => {
    loadEnv()
    const { catalogRolls, portalRolls } = await import("./b2b-portals.ts")
    const both = await catalogRolls()
    const kockartzOnly = await portalRolls("Kockartz")
    for (const expected of BAGUETTES) {
      const fromBoth = both.find((roll) => roll.bakery === "Kockartz" && roll.name === expected.name)
      const fromKockartz = kockartzOnly.find((roll) => roll.name === expected.name)
      assert.equal(fromBoth?.sku, expected.sku)
      assert.equal(fromBoth?.price, expected.price)
      assert.equal(fromBoth?.group, "Baguette")
      assert.equal(fromKockartz?.sku, expected.sku)
      assert.equal(fromKockartz?.price, expected.price)
      assert.equal(fromKockartz?.group, "Baguette")
    }
    assert.equal(both.filter((roll) => roll.bakery === "Kockartz" && roll.group === "Baguette").length, 6)
    assert.equal(kockartzOnly.filter((roll) => roll.group === "Baguette").length, 6)
  })

  it("still hides a Kockartz baguette without a sku, a set, or a draft that is not bread", () => {
    assert.match(portals, /if \(!group \|\| !sku \|\| isSet\(product\) \|\| \(group !== "Brot" && product.status !== "active"\)\) return \[\]/)
    assert.equal(BAGUETTES.every((item) => item.sku && item.price > 0), true)
    assert.equal(BAGUETTES.some((item) => item.sku === "K96"), false)
    assert.equal(BAGUETTES.find((item) => item.name === "Pain Paillasse hell")?.sku, "K_106")
  })
})
