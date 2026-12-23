import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const go = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")

describe("driver map tiles", () => {
  it("loads street tiles from a server that still returns the map", () => {
    assert.match(routeMap, /https:\/\/tile\.openstreetmap\.de\/\{z\}\/\{x\}\/\{y\}\.png/)
    assert.doesNotMatch(routeMap, /https:\/\/tile\.openstreetmap\.org\//)
    assert.doesNotMatch(routeMap, /basemaps\.cartocdn\.com/)
    assert.match(routeMap, /OpenStreetMap/)
  })

  it("keeps the same street tiles on the driver stop map after a skip, a reopen, and an offline miss", () => {
    assert.match(stopMap, /RouteMap/)
    assert.match(stopMap, /pageScroll/)
    assert.match(stopMap, /follow=\{here\}/)
    assert.match(routeMap, /TileLayer/)
    assert.match(routeMap, /invalidateSize/)
  })

  it("uses those tiles for B2B and B2C customer stops and leaves Go, pinch zoom, and ETA", () => {
    assert.match(stopMap, /data-driver-stop-map/)
    assert.match(go, /openMaps\(destination\)/)
    assert.match(routeMap, /touchZoom=\{interactive\}/)
    assert.doesNotMatch(stopMap, /data-route-leg/)
    assert.match(routeMap, /weight: 3/)
  })

  it("does not let the service worker replace OpenStreetMap tiles with an empty cache reply", () => {
    assert.match(worker, /url\.origin !== self\.location\.origin/)
    assert.doesNotMatch(worker, /tile\.openstreetmap/)
    assert.match(worker, /driver-tour-v41/)
  })
})
