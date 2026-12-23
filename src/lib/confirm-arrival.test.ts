import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { confirmArrivalLabel, confirmButtonMeta } from "./confirm-arrival.ts"
import { confirmOdometerText } from "./confirm-odometer.ts"
import { formatRouteArrival } from "./route-eta.ts"

const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")

describe("arrival time on Bestätigen", () => {
  it("puts the arrival clock next to the meters on the confirm button", () => {
    const now = Date.parse("2026-12-23T04:00:00+01:00")
    const arrival = formatRouteArrival(26 * 60, now, "de-DE")
    assert.equal(arrival, "04:26")
    assert.equal(confirmArrivalLabel(arrival, "Ankunft {time}"), "Ankunft 04:26")
    assert.equal(confirmButtonMeta(3865, "Ankunft 04:26"), "3865 m Ankunft 04:26")
    assert.equal(confirmOdometerText(3865), "3865 m")
  })

  it("keeps the meters when the route has no arrival time yet", () => {
    assert.equal(confirmArrivalLabel("", "Ankunft {time}"), "")
    assert.equal(confirmArrivalLabel("04:26", ""), "")
    assert.equal(confirmButtonMeta(1511, ""), "1511 m")
    assert.equal(confirmButtonMeta(null, "Ankunft 04:26"), "Ankunft 04:26")
    assert.equal(confirmButtonMeta(null, ""), "")
  })

  it("reads the same OSRM travel time the map used, and hides a zero duration", () => {
    const now = Date.parse("2026-12-22T04:00:00+01:00")
    assert.equal(formatRouteArrival(600, now, "de-DE"), "04:10")
    assert.equal(formatRouteArrival(0, now, "de-DE"), "")
    assert.match(goods, /osrmDrivingRoutes/)
    assert.match(goods, /formatRouteArrival/)
    assert.match(goods, /rankRoutesByDistance/)
    assert.match(button, /data-confirm-arrival/)
    assert.match(button, /confirmButtonMeta|arrival/)
  })

  it("takes the arrival time and the road length off the stop map", () => {
    assert.doesNotMatch(stopMap, /data-route-eta=/)
    assert.doesNotMatch(stopMap, /routeEta/)
    assert.doesNotMatch(stopMap, /\beta=\{/)
    assert.doesNotMatch(stopMap, /data-route-leg/)
    assert.match(routeMap, /data-route-leg/)
    assert.doesNotMatch(stopMap, /eta=\{/)
  })

  it("keeps arrival on Bestätigen and leaves the customer card without Go", () => {
    assert.doesNotMatch(goods, /showCustomerGo\(/)
    assert.doesNotMatch(goods, /GoHoldButton/)
    assert.match(goods, /ConfirmStopButton/)
    assert.match(goods, /arrival=\{/)
    assert.match(button, /data-confirm=/)
    assert.match(button, /data-stop-distance/)
    assert.match(button, /data-confirm-arrival/)
  })

  it("keeps arrival on Bestätigen after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(goods, /watchPosition|metersTo/)
    assert.match(goods, /here/)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*ConfirmStopButton|ConfirmStopButton.*b2b/i)
    assert.match(button, /readDeliveries\(day\)/)
  })

  it("loads the moved arrival time with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v32/)
  })
})
