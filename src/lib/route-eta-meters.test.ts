import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { haversineMeters } from "./route-straight.ts"
import { formatRemainingMeters, remainingStopMeters } from "./route-eta.ts"

const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

const driver = { latitude: 50.7475055, longitude: 6.15996 }
const client = { latitude: 50.7513619, longitude: 6.1669031 }

describe("remaining meters next to driver ETA", () => {
  it("shows the live meters from the driver to the client", () => {
    const meters = remainingStopMeters(driver, client)
    const expected = Math.round(haversineMeters(driver, client))
    assert.equal(meters, expected)
    assert.equal(meters != null && meters > 40, true)
    assert.equal(formatRemainingMeters(meters), `${expected} m`)
    assert.equal(formatRemainingMeters(2400), "2400 m")
    assert.equal(formatRemainingMeters(0), "0 m")
  })

  it("drops the remaining meters as the driver gets closer", () => {
    const far = remainingStopMeters(driver, client)
    const near = remainingStopMeters({ latitude: 50.7512, longitude: 6.1667 }, client)
    assert.equal(far != null && near != null && near < far, true)
    assert.equal(formatRemainingMeters(near).endsWith(" m"), true)
  })

  it("hides the meters when the phone or the client has no position", () => {
    assert.equal(remainingStopMeters(null, client), null)
    assert.equal(remainingStopMeters(driver, { latitude: null, longitude: 6.16 }), null)
    assert.equal(remainingStopMeters(driver, { latitude: 50.75, longitude: null }), null)
    assert.equal(formatRemainingMeters(null), "")
    assert.equal(formatRemainingMeters(Number.NaN), "")
    assert.equal(formatRemainingMeters(-4), "")
  })

  it("keeps the remaining meters on Bestätigen and off the stop map", () => {
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    assert.doesNotMatch(stopMap, /remainingStopMeters/)
    assert.doesNotMatch(stopMap, /formatRemainingMeters/)
    assert.doesNotMatch(stopMap, /etaMeters/)
    assert.doesNotMatch(stopMap, /data-route-eta-meters/)
    assert.match(routeMap, /data-route-eta-meters/)
    assert.match(routeMap, /etaMeters/)
    assert.match(button, /confirmOdometerText/)
    assert.match(button, /data-stop-distance/)
    assert.match(goods, /meters=\{meters\}/)
  })

  it("keeps the meters after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
    const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
    assert.match(stopMap, /watchPosition/)
    assert.match(stopMap, /follow=\{here\}/)
    assert.match(list, /DriverStopMap/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
  })

  it("loads the meters with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v28/)
  })
})
