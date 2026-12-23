import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")

describe("driver route line and following stops", () => {
  it("draws a thinner route line after the heading scale", () => {
    assert.match(routeMap, /weight: 3/)
    assert.doesNotMatch(routeMap, /weight: 5/)
    assert.match(routeMap, /scale\(1\.45\)/)
  })

  it("does not stretch the open stop to the full screen and hide the next stops behind white space", () => {
    assert.doesNotMatch(stack, /100dvh/)
    assert.match(stack, /data-driver-fit/)
    assert.match(stack, /driverFitMapHeight/)
    assert.match(list, /data-driver-stop-row/)
    assert.doesNotMatch(css, /\[data-driver-stop-row\][^{]*\{[^}]*display:\s*none/)
  })

  it("keeps the next customer rows in the same list after a B2B or B2C stop", () => {
    assert.match(list, /routeStops\.map/)
    assert.match(list, /<DriverStopStack/)
    assert.doesNotMatch(list, /routeStops\.slice\(0,\s*1\)/)
  })
})
