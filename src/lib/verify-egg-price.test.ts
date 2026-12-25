import assert from "node:assert/strict"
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

const { catalogRolls, portalNote, portalDayOrder } = await import("./b2b-portals.ts")

const LINES = [
  { name: "Brötchen", quantity: 10, article: "H1" },
  { name: "Weisse Eier", quantity: 10, article: "" },
  { name: "Braune Eier", quantity: 10, article: "" },
  { name: "Oberländer 1000g geschnitten", quantity: 1, article: "" },
  { name: "SPK 500g", quantity: 1, article: "H145" },
]

describe("verify egg price", () => {
  it("prices white and brown eggs at 45 cents, not Bio Bagels", async () => {
    const rolls = await catalogRolls()
    const bagel = rolls.find((product) => product.name === "Bio Bagels")
    assert.equal(bagel?.price, 1.3)
    const priced = portalNote(rolls, LINES)
    const white = priced.find((line) => line.name === "Weisse Eier")
    const brown = priced.find((line) => line.name === "Braune Eier")
    const rollsLine = priced.find((line) => line.name === "Brötchen")
    assert.equal(white?.unitPrice, 0.45)
    assert.equal(brown?.unitPrice, 0.45)
    assert.notEqual(white?.unitPrice, 1.3)
    assert.equal(rollsLine?.unitPrice, 0.5)
    assert.equal(white!.unitPrice! * white!.quantity, 4.5)
  })

  it("keeps the 28 December copy on the same items with the corrected egg prices", async () => {
    const rolls = await catalogRolls()
    const day = await portalDayOrder("0410c734-2e6b-4a5e-b34a-23aea9e8215e", "2026-12-28")
    const names = day.lines.map((line) => line.name)
    for (const line of LINES) assert.equal(names.includes(line.name), true)
    assert.equal(day.lines.find((line) => line.name === "Brötchen")?.quantity, 10)
    assert.equal(day.lines.find((line) => line.name === "Weisse Eier")?.quantity, 10)
    assert.equal(day.lines.find((line) => line.name === "Braune Eier")?.quantity, 10)
    const priced = portalNote(rolls, day.lines)
    assert.equal(priced.find((line) => line.name === "Weisse Eier")?.unitPrice, 0.45)
    assert.equal(priced.find((line) => line.name === "Braune Eier")?.unitPrice, 0.45)
    assert.equal(priced.find((line) => line.name === "Brötchen")?.unitPrice, 0.5)
    assert.equal(priced.find((line) => line.name === "SPK 500g")?.unitPrice, 2.95)
    assert.equal(priced.find((line) => line.name === "Oberländer 1000g geschnitten")?.unitPrice, 4.8)
  })
})
