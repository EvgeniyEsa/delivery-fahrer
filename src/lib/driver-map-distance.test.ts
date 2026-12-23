import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { confirmOdometerText } from "./confirm-odometer.ts"
import { formatPathLeg, pathMeters } from "./route-line.ts"
import { formatRemainingMeters, remainingStopMeters } from "./route-eta.ts"
import { haversineMeters } from "./route-straight.ts"

const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

const driver = { latitude: 50.7475055, longitude: 6.15996 }
const client = { latitude: 50.7513619, longitude: 6.1669031 }
const road: Array<[number, number]> = [
  [50.7475055, 6.15996],
  [50.749, 6.162],
  [50.7505, 6.1645],
  [50.7513619, 6.1669031],
]

describe("driver map hides the top distance", () => {
  it("keeps the road length off the stop map and leaves the meters on Bestätigen", () => {
    const roadMeters = pathMeters(road)
    const straight = Math.round(haversineMeters(driver, client))
    assert.equal(roadMeters > straight, true)
    assert.match(formatPathLeg(road), /km · \d+ min$|m · \d+ min$/)
    assert.equal(confirmOdometerText(straight), `${straight} m`)
    assert.doesNotMatch(stopMap, /formatPathLeg/)
    assert.doesNotMatch(stopMap, /data-route-leg/)
    assert.doesNotMatch(stopMap, /leg=\{/)
    assert.match(button, /confirmOdometerText/)
    assert.match(button, /data-stop-distance/)
    assert.match(goods, /meters=\{meters\}/)
  })

  it("keeps the remaining map meters off the stop map as well", () => {
    const meters = remainingStopMeters(driver, client)
    assert.equal(meters, Math.round(haversineMeters(driver, client)))
    assert.equal(formatRemainingMeters(meters).endsWith(" m"), true)
    assert.doesNotMatch(stopMap, /remainingStopMeters/)
    assert.doesNotMatch(stopMap, /formatRemainingMeters/)
    assert.doesNotMatch(stopMap, /etaMeters/)
    assert.doesNotMatch(stopMap, /data-route-eta-meters/)
    assert.match(routeMap, /data-route-leg/)
    assert.match(routeMap, /data-route-eta-meters/)
  })

  it("keeps OSRM route lengths off the stop map and leaves the meters on Bestätigen", () => {
    assert.doesNotMatch(stopMap, /formatRouteMeters/)
    assert.doesNotMatch(stopMap, /data-route-choice/)
    assert.doesNotMatch(stopMap, / km/)
    assert.match(stopMap, /rankRoutesByDistance/)
    assert.match(button, /data-stop-distance/)
    assert.match(button, /confirmOdometerText/)
  })

  it("hides the top distance when the phone has no position", () => {
    assert.equal(remainingStopMeters(null, client), null)
    assert.equal(confirmOdometerText(null), "")
    assert.doesNotMatch(stopMap, /formatPathLeg/)
    assert.match(button, /stopDistanceUnknown/)
  })

  it("hides the top distance after a skipped stop and a reopen", () => {
    assert.match(stopMap, /keepRoadLine/)
    assert.match(stopMap, /follow=\{here\}/)
    assert.doesNotMatch(stopMap, /data-route-leg/)
    assert.match(list, /DriverStopMap/)
    assert.match(goods, /readDeliveries/)
  })

  it("hides the top distance after a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.match(list, /DriverCustomerGoods/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
    assert.doesNotMatch(stopMap, /formatPathLeg/)
    assert.match(button, /data-confirm/)
  })

  it("loads the map without the top distance from the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v33/)
  })
})
