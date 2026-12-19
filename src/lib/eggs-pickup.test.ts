import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  bakeryKeysTaken,
  bakeryPickupReady,
  eggKeysTaken,
  eggPickupKey,
  requiredPickupKeys,
} from "./bakery-pickup.ts"
describe("eggs stay separate and can be marked collected", () => {
  it("does not count Bio Eier 10er as a Heidbüchel bakery line on the driver card", () => {
    const source = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
    assert.match(source, /bakery: ""/)
    assert.doesNotMatch(source, /isEggName\(name\) \? "Heidbüchel"/)
    const keys = requiredPickupKeys(
      [
        { name: "Brötchen", bakery: "Heidbüchel", article: "H1" },
        { name: "Bio Eier 10er", bakery: "", article: "" },
      ],
      "",
    )
    assert.equal(keys.some((key) => key.startsWith("Heidbüchel|") && key.includes("Eier")), false)
    assert.equal(keys.includes(eggPickupKey({ name: "Bio Eier 10er", article: "" }, 1)), true)
  })

  it("lets the driver mark eggs and keeps the note closed until they are collected", () => {
    const keys = requiredPickupKeys(
      [
        { name: "Brötchen", bakery: "Heidbüchel", article: "H1" },
        { name: "Bio Eier 10er", bakery: "", article: "" },
      ],
      "",
    )
    const rolls = keys.filter((key) => key.startsWith("Heidbüchel|"))
    assert.equal(eggKeysTaken(keys, rolls), false)
    assert.equal(bakeryKeysTaken(keys, "Heidbüchel", rolls) && eggKeysTaken(keys, rolls), false)
    assert.equal(bakeryPickupReady(["stop"], {}, "Heidbüchel"), false)

    assert.equal(eggKeysTaken(keys, keys), true)
    assert.equal(bakeryKeysTaken(keys, "Heidbüchel", keys) && eggKeysTaken(keys, keys), true)
    assert.equal(bakeryPickupReady(["stop"], { stop: ["Heidbüchel"] }, "Heidbüchel"), true)
  })

  it("keeps an egg line clickable without giving it a bakery", () => {
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    assert.match(goods, /const markable = bakery !== "" \|\| egg/)
    assert.match(list, /isEggName\(item\.name\)/)
    assert.match(list, /eggPickupKey\(item, index\)/)
  })
})
