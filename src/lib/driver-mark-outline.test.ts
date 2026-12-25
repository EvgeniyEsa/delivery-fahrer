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

  it("puts a graphite halo behind the driver pin so it stays visible on the map", () => {
    assert.match(routeMap, /data-driver-mark-halo/)
    assert.match(routeMap, /data-driver-mark-offset/)
    assert.match(routeMap, /#3a3d42/)
    assert.match(routeMap, /border-radius:9999px/)
    assert.match(routeMap, /point\.id === "driver"/)
    assert.doesNotMatch(routeMap, /data-driver-mark-halo[\s\S]{0,180}background:#fff/)
  })

  it("fades the graphite halo to transparent without a hard edge", () => {
    assert.match(routeMap, /data-driver-mark-halo/)
    assert.match(routeMap, /radial-gradient\(/)
    assert.match(routeMap, /#3a3d42/)
    assert.match(routeMap, /transparent|\/ 0%\)|rgb\(58 61 66 \/ 0%\)/)
    assert.doesNotMatch(routeMap, /background:#3a3d42/)
    assert.doesNotMatch(routeMap, /0 0 0 2px #3a3d42/)
    assert.match(routeMap, /drop-shadow\([^)]*#fff/)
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
    assert.match(routeMap, /data-driver-mark-halo/)
    assert.match(routeMap, /#3a3d42/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
  })

  it("loads the outlined pin with the new driver cache", () => {
    assert.match(keep, /driver-tour/)
    assert.match(worker, /driver-tour/)
    assert.match(legacyWorker, /driver-tour/)
    assert.doesNotMatch(worker, /driver-tour-v28/)
  })
})
