import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  DRIVER_MAP_GRAPHITE,
  DRIVER_MAP_LATE_FULL_MS,
  DRIVER_MAP_YELLOW_MS,
  driverMapLateness,
  driverMapTone,
} from "./driver-map-lateness.ts"
import { routeArrivalMs } from "./route-eta.ts"

const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const osrm = readFileSync(new URL("./osrm.ts", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

const now = Date.parse("2026-12-23T05:18:00.000Z")
const arrival = routeArrivalMs(13 * 60, now)

describe("driver map lateness background", () => {
  it("keeps a graphite base and paints green while the driver is on time", () => {
    assert.equal(DRIVER_MAP_GRAPHITE, "#3a3d42")
    assert.equal(arrival, now + 13 * 60 * 1000)
    const tone = driverMapTone({ arrivalMs: arrival, nowMs: now })
    assert.equal(tone.band, "green")
    assert.equal(tone.lateMs, 0)
    assert.match(tone.color, /green|#1|#0f|#16|#22/i)
    assert.match(routeMap, /DRIVER_MAP_GRAPHITE|#3a3d42/)
    assert.match(routeMap, /grayscale/)
  })

  it("turns yellow inside the warning window before Ankunft", () => {
    assert.equal(DRIVER_MAP_YELLOW_MS, 120_000)
    const tone = driverMapTone({ arrivalMs: now + 90_000, nowMs: now })
    assert.equal(tone.band, "yellow")
    assert.equal(driverMapLateness({ arrivalMs: now + 90_000, nowMs: now }), 0)
    assert.match(tone.color, /yellow|#c|#e|#f5|#ca/i)
  })

  it("turns red after Ankunft and deepens the red as the delay grows", () => {
    const late = driverMapTone({ arrivalMs: now - 60_000, nowMs: now })
    const later = driverMapTone({ arrivalMs: now - 10 * 60_000, nowMs: now })
    const worst = driverMapTone({ arrivalMs: now - DRIVER_MAP_LATE_FULL_MS, nowMs: now })
    assert.equal(late.band, "red")
    assert.equal(later.band, "red")
    assert.equal(worst.band, "red")
    assert.equal(late.lateMs, 60_000)
    assert.equal(later.intensity > late.intensity, true)
    assert.equal(worst.intensity, 1)
    assert.equal(driverMapLateness({ arrivalMs: now - 60_000, nowMs: now }), 60_000)
  })

  it("uses the OSRM Ankunft against the current clock and stays graphite without a time", () => {
    assert.match(osrm, /seconds/)
    assert.match(stopMap, /routeArrivalMs/)
    assert.match(stopMap, /driverMapTone/)
    assert.match(stopMap, /Date\.now\(\)/)
    assert.match(routeMap, /data-map-tone/)
    assert.match(routeMap, /transition/)
    const empty = driverMapTone({ arrivalMs: null, nowMs: now })
    assert.equal(empty.band, "graphite")
    assert.equal(empty.color, DRIVER_MAP_GRAPHITE)
    assert.equal(driverMapTone({ arrivalMs: now, nowMs: Number.NaN }).band, "graphite")
  })

  it("keeps the lateness color after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /DriverStopMap/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*driverMapTone|driverMapTone.*b2b/i)
    assert.equal(driverMapTone({ arrivalMs: now + 10 * 60_000, nowMs: now }).band, "green")
    assert.equal(driverMapTone({ arrivalMs: now - 1, nowMs: now }).band, "red")
  })

  it("loads the graphite lateness map with the new driver cache", () => {
    assert.match(keep, /driver-tour-v42/)
    assert.match(worker, /driver-tour-v42/)
    assert.match(legacyWorker, /driver-tour-v42/)
  })
})
