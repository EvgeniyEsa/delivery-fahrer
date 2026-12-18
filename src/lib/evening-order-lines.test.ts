import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { parseEveningLines } from "./evening-order-lines.ts"

describe("evening order lines", () => {
  it("keeps a B2C bread that was saved without an article number", () => {
    const lines = parseEveningLines([
      { name: "Dinkelbrötchen", article: "H13", quantity: 20 },
      { name: "Oberländer 500g geschnitten", article: "", quantity: 1 },
      { name: "Hörnchen", article: "H18", quantity: 2 },
    ])
    assert.deepEqual(
      lines.map((line) => `${line.name} ${line.quantity}`),
      ["Dinkelbrötchen 20", "Oberländer 500g geschnitten 1", "Hörnchen 2"],
    )
  })

  it("keeps a B2B line that has an article", () => {
    const lines = parseEveningLines([{ name: "Landbrot", article: "M12", quantity: 4 }])
    assert.equal(lines[0]?.article, "M12")
    assert.equal(lines[0]?.quantity, 4)
  })

  it("keeps a bakery pickup line and drops a nameless or empty quantity", () => {
    const lines = parseEveningLines([
      { name: "Kockartz Brötchen", article: "H1", quantity: 10 },
      { name: "  ", article: "H2", quantity: 1 },
      { name: "Hörnchen", article: "H18", quantity: 0 },
      { name: "Dinkelbrötchen", article: "H13", quantity: 1000 },
      { name: "Brötchen", article: "H4", quantity: 1.5 },
    ])
    assert.deepEqual(lines, [{ name: "Kockartz Brötchen", article: "H1", quantity: 10 }])
  })

  it("reads a quantity stored as text", () => {
    const lines = parseEveningLines([{ name: "Oberländer 500g geschnitten", quantity: "1" }])
    assert.deepEqual(lines, [{ name: "Oberländer 500g geschnitten", article: "", quantity: 1 }])
  })

  it("is the reader used by the stored evening orders", () => {
    const source = readFileSync(new URL("./evening-orders.ts", import.meta.url), "utf8")
    assert.match(source, /parseEveningLines/)
    assert.doesNotMatch(source, /!name \|\| !article/)
  })
})
