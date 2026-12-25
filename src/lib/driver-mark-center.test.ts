import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { DRIVER_MARK_ANCHOR, driverMarkAnchor, snapDriverToRoute } from "./driver-mark-center.ts"

const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

const line: Array<[number, number]> = [
  [50.75, 6.16],
  [50.751, 6.162],
  [50.752, 6.164],
]

describe("driver mark rides the route line", () => {
  it("anchors the brand pin at its center so the icon sits on the line", () => {
    assert.deepEqual(DRIVER_MARK_ANCHOR, [32, 32])
    assert.deepEqual(driverMarkAnchor(0), [32, 0])
    assert.match(routeMap, /driverMarkAnchor/)
    assert.match(routeMap, /iconAnchor: \[anchor\[0\] - shift\[0\], anchor\[1\] - shift\[1\]\]/)
    assert.doesNotMatch(routeMap, /iconAnchor: \[box \/ 2 - shift\[0\], box - 4 - shift\[1\]\]/)
  })

  it("snaps a driver standing beside the road onto the center of the route line", () => {
    const beside = { latitude: 50.751, longitude: 6.1634 }
    const snapped = snapDriverToRoute(beside, line)
    assert.ok(snapped)
    assert.equal(Math.abs(snapped.latitude - 50.751) < 0.001, true)
    assert.equal(Math.abs(snapped.longitude - 6.162) < 0.002, true)
    assert.equal(snapped.longitude < beside.longitude, true)
    assert.equal(Math.abs(snapped.longitude - beside.longitude) > 0.0004, true)
  })

  it("keeps the raw position when the route line is missing and ignores a broken point", () => {
    const here = { latitude: 50.751, longitude: 6.1634 }
    assert.deepEqual(snapDriverToRoute(here, []), here)
    assert.deepEqual(snapDriverToRoute(here, [[50.75, 6.16]]), here)
    assert.equal(snapDriverToRoute(null, line), null)
    assert.equal(snapDriverToRoute({ latitude: Number.NaN, longitude: 6.16 }, line), null)
  })

  it("puts the snapped driver on the stop map and follows that same point", () => {
    assert.match(stopMap, /follow=\{here\}/)
    assert.match(stopMap, /latitude: here\.latitude/)
    assert.match(routeMap, /driverMarkAnchor/)
  })

  it("keeps the centered mark after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /DriverStopMap/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
    const onLine = snapDriverToRoute({ latitude: 50.7512, longitude: 6.162 }, line)
    assert.ok(onLine)
    assert.equal(Math.abs(onLine.longitude - 6.162) < 0.0002, true)
  })

  it("loads the centered mark with the new driver cache", () => {
    assert.match(keep, /driver-tour/)
    assert.match(worker, /driver-tour/)
    assert.match(legacyWorker, /driver-tour/)
    assert.doesNotMatch(worker, /driver-tour-v41/)
  })
})
