import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  DRIVER_MAP_HOME_ZOOM,
  DRIVER_MAP_RECENTER,
  mapHomeView,
  mapNeedsRecenter,
} from "./driver-map-recenter.ts"

const map = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const phrases = readFileSync(new URL("./driver-phrases.ts", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")
const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")

const driver = { latitude: 50.7475055, longitude: 6.15996 }

describe("driver map recenter button", () => {
  it("returns the home zoom and the driver position", () => {
    assert.equal(DRIVER_MAP_HOME_ZOOM, 16)
    assert.deepEqual(mapHomeView(driver), { latitude: 50.7475055, longitude: 6.15996, zoom: 16 })
    assert.equal(mapHomeView(null), null)
  })

  it("asks for recenter after a pinch zoom-out and stays quiet on the home view", () => {
    assert.equal(mapNeedsRecenter({ zoom: 16, homeZoom: 16, shifted: false }), false)
    assert.equal(mapNeedsRecenter({ zoom: 13, homeZoom: 16, shifted: false }), true)
    assert.equal(mapNeedsRecenter({ zoom: 16, homeZoom: 16, shifted: true }), true)
    assert.equal(mapNeedsRecenter({ zoom: 18, homeZoom: 16, shifted: false }), true)
  })

  it("puts the recenter button in the bottom-left of the stop map and restores the home view", () => {
    assert.match(map, /data-map-recenter/)
    assert.match(map, /left-2/)
    assert.match(map, /bottom-2/)
    assert.doesNotMatch(map, /items-center/)
    assert.doesNotMatch(map, /justify-center/)
    assert.doesNotMatch(map, /left-1\/2/)
    assert.doesNotMatch(map, /top-1\/2/)
    assert.doesNotMatch(map, /-translate-x-1\/2/)
    assert.doesNotMatch(map, /-translate-y-1\/2/)
    assert.match(map, /DRIVER_MAP_RECENTER|driver-map-recenter/)
    assert.match(routeMap, /driver-map-recenter/)
    assert.match(routeMap, /setView/)
    assert.match(routeMap, /DRIVER_MAP_HOME_ZOOM|mapHomeView/)
    assert.match(phrases, /mapRecenter: "Zentrieren"/)
    assert.match(phrases, /mapRecenter: "Центрировать"/)
    assert.equal(DRIVER_MAP_RECENTER, "driver-map-recenter")
  })

  it("keeps the recenter button on the map, above the splitter and the customer card", () => {
    assert.match(map, /data-driver-stop-map/)
    assert.match(map, /overflow-hidden/)
    assert.match(map, /absolute inset-0/)
    assert.match(map, /left-2/)
    assert.match(map, /bottom-2/)
    const mapAt = stack.indexOf("data-driver-split-map")
    const splitAt = stack.indexOf("data-driver-split=")
    const cardAt = stack.indexOf("data-driver-stop-card")
    assert.equal(mapAt > 0, true)
    assert.equal(splitAt > mapAt, true)
    assert.equal(cardAt > splitAt, true)
    assert.match(list, /<DriverStopStack/)
    assert.match(list, /map=\{/)
    assert.match(list, /card=\{/)
  })

  it("keeps pinch zoom and does not add plus or minus zoom buttons", () => {
    assert.match(routeMap, /map\.touchZoom\.enable\(\)/)
    assert.match(routeMap, /touch-action:pan-y pinch-zoom/)
    assert.doesNotMatch(map, /zoomIn|zoomOut|ZoomControl|data-map-zoom/)
    assert.doesNotMatch(routeMap, /zoomIn|zoomOut|ZoomControl|data-map-zoom/)
  })

  it("keeps the bottom-left recenter button after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /DriverStopMap/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.match(map, /data-map-recenter/)
    assert.match(map, /left-2/)
    assert.match(map, /bottom-2/)
    assert.doesNotMatch(map, /left-1\/2/)
    assert.doesNotMatch(list, /b2b.*data-map-recenter|data-map-recenter.*b2b/i)
    assert.equal(mapNeedsRecenter({ zoom: 12, homeZoom: 16, shifted: false }), true)
  })

  it("loads the bottom-left recenter button with the new driver cache", () => {
    assert.match(keep, /driver-tour/)
    assert.match(worker, /driver-tour/)
    assert.match(legacyWorker, /driver-tour/)
    assert.doesNotMatch(worker, /driver-tour-v40/)
  })
})
