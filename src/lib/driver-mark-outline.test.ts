import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("driver brand mark outline", () => {
  it("keeps the orange Brotli pin and draws a white outline around it", () => {
    assert.match(routeMap, /point\.id === "driver"/)
    assert.match(routeMap, /\/brand\/brotli-mark\.png/)
    assert.match(routeMap, /data-driver-mark/)
    assert.match(routeMap, /data-driver-mark-outline/)
    assert.match(routeMap, /drop-shadow\([^)]*#fff/)
    assert.match(routeMap, /#1d4ed8/)
  })

  it("keeps the outlined pin on the driver stop map", () => {
    assert.match(stopMap, /id: "driver"/)
    assert.match(stopMap, /RouteMap/)
    assert.match(routeMap, /markerIcon/)
  })

  it("keeps the outline after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
    const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
    assert.match(stopMap, /follow=\{here\}/)
    assert.match(list, /DriverStopMap/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
  })

  it("loads the outlined pin with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v28/)
  })
})
