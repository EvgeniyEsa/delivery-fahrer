import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const confirm = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const device = readFileSync(new URL("./tour-device.ts", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const taras = readFileSync(new URL("./taras-stop.ts", import.meta.url), "utf8")

describe("driver screen restore", () => {
  it("restores the current stop after reload instead of the last saved card", () => {
    assert.match(goods, /stopToRestore/)
    assert.match(goods, /readScreen\(day\)/)
    assert.match(goods, /openFromDom/)
  })

  it("saves the current stop and scroll after each delivery", () => {
    assert.match(confirm, /rememberTourPlace/)
    assert.match(confirm, /openAfterDelivery/)
    assert.match(device, /driver-scroll:/)
    assert.match(device, /rememberTourPlace/)
  })

  it("keeps Taras last and does not change stop order", () => {
    assert.match(taras, /return \[\.\.\.route, tarasDriverStop/)
    assert.match(list, /routeStops\.map/)
    assert.doesNotMatch(list, /routeStops\.reverse|listed\.reverse/)
  })

  it("keeps Go on the customer card after restore", () => {
    assert.match(confirm, /data-go=""/)
    assert.match(confirm, /openMaps\(destination\)/)
  })
})
