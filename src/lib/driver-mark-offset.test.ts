import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  DRIVER_MARK_BACK,
  DRIVER_MARK_BOX,
  driverMarkAnchor,
  driverMarkCoversAhead,
} from "./driver-mark-center.ts"

const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("driver mark offset behind the route", () => {
  it("moves the pin back so the GPS point sits on the front edge", () => {
    assert.equal(DRIVER_MARK_BOX, 64)
    assert.equal(DRIVER_MARK_BACK, 32)
    assert.deepEqual(driverMarkAnchor(0), [32, 0])
    assert.notDeepEqual(driverMarkAnchor(0), [32, 32])
    assert.equal(driverMarkCoversAhead(0, 8), false)
    assert.equal(driverMarkCoversAhead(0, 24), false)
  })

  it("keeps the upcoming turn clear when the map turns with the heading", () => {
    assert.deepEqual(driverMarkAnchor(-90), [64, 32])
    assert.deepEqual(driverMarkAnchor(90), [0, 32])
    assert.deepEqual(driverMarkAnchor(180), [32, 64])
    assert.equal(driverMarkCoversAhead(-90, 12), false)
    assert.equal(driverMarkCoversAhead(90, 12), false)
    assert.equal(driverMarkCoversAhead(180, 12), false)
    assert.equal(driverMarkCoversAhead(-45, 16), false)
  })

  it("falls back to a north-up back shift when the heading is missing", () => {
    assert.deepEqual(driverMarkAnchor(Number.NaN), [32, 0])
    assert.deepEqual(driverMarkAnchor(undefined), [32, 0])
    assert.equal(driverMarkCoversAhead(0, 0), true)
  })

  it("draws the offset pin on the driver stop map and keeps the white outline", () => {
    assert.match(routeMap, /driverMarkAnchor\(rotation/)
    assert.match(routeMap, /data-driver-mark-offset/)
    assert.match(routeMap, /drop-shadow\([^)]*#fff/)
    assert.match(routeMap, /radial-gradient\(/)
    assert.match(routeMap, /#3a3d42/)
    assert.match(stopMap, /id: "driver"/)
    assert.match(stopMap, /mapRotation\("heading"/)
    assert.match(stopMap, /follow=\{here\}/)
    assert.doesNotMatch(routeMap, /iconAnchor: \[DRIVER_MARK_ANCHOR\[0\]/)
  })

  it("keeps the offset after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /DriverStopMap/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.match(routeMap, /data-driver-mark-offset/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
    assert.equal(driverMarkCoversAhead(-90, 20), false)
  })

  it("loads the offset pin with the new driver cache", () => {
    assert.match(keep, /driver-tour/)
    assert.match(worker, /driver-tour/)
    assert.match(legacyWorker, /driver-tour/)
    assert.doesNotMatch(worker, /driver-tour-v47/)
  })
})
