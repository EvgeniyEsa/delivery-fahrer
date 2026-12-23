import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("customer card has Bestätigen and no Go", () => {
  it("starts Waren collapsed", () => {
    const fold = readFileSync(new URL("../components/driver-stop-goods.tsx", import.meta.url), "utf8")
    assert.match(fold, /useState\(startOpen\)/)
    assert.match(fold, /startOpen = false/)
  })

  it("leaves Bestätigen on the card and removes the customer Go button", () => {
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    const actions = goods.slice(goods.indexOf("export function CustomerStopActions"))
    assert.match(actions, /ConfirmStopButton/)
    assert.doesNotMatch(actions, /GoHoldButton/)
    assert.doesNotMatch(actions, /showCustomerGo/)
  })

  it("does not hide the bakery map Go or the way home", () => {
    const map = readFileSync(new URL("../components/map-go.tsx", import.meta.url), "utf8")
    const home = readFileSync(new URL("../components/driver-cheer.tsx", import.meta.url), "utf8")
    assert.doesNotMatch(map, /showCustomerGo/)
    assert.doesNotMatch(home, /showCustomerGo/)
    assert.match(map, /data-go=""/)
    assert.match(home, /data-go=""/)
  })
})
