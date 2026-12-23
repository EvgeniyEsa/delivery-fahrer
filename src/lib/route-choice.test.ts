import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { nextRouteChoice, rankRoutesByDistance } from "./route-choice.ts"

const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const osrm = readFileSync(new URL("./osrm.ts", import.meta.url), "utf8")

describe("driver route choices", () => {
  it("ranks routes by mileage and keeps the shortest first", () => {
    const ranked = rankRoutesByDistance([
      { line: [[50.7, 6.1], [50.71, 6.11]], meters: 2400 },
      { line: [[50.7, 6.1], [50.72, 6.12]], meters: 1800 },
      { line: [[50.7, 6.1], [50.73, 6.13]], meters: 3100 },
    ])
    assert.deepEqual(ranked.map((route) => route.meters), [1800, 2400, 3100])
  })

  it("drops a broken route and keeps one usable line", () => {
    const ranked = rankRoutesByDistance([
      { line: [[50.7, 6.1]], meters: 900 },
      { line: [[50.7, 6.1], [50.71, 6.11]], meters: 0 },
      { line: [[50.7, 6.1], [50.72, 6.12]], meters: 1500 },
    ])
    assert.equal(ranked.length, 1)
    assert.equal(ranked[0]?.meters, 1500)
  })

  it("starts on the shortest route and keeps a tapped detour until the stop changes", () => {
    assert.equal(nextRouteChoice(0, 3, true), 0)
    assert.equal(nextRouteChoice(2, 3, false), 2)
    assert.equal(nextRouteChoice(2, 2, false), 0)
    assert.match(stopMap, /rankRoutesByDistance/)
    assert.doesNotMatch(stopMap, /data-route-choice/)
    assert.doesNotMatch(stopMap, /formatRouteMeters/)
  })

  it("asks the road service for alternatives and draws the shortest line without km buttons", () => {
    assert.match(osrm, /alternatives=true/)
    assert.match(osrm, /osrmDrivingRoutes/)
    assert.match(stopMap, /osrmDrivingRoutes/)
    assert.match(stopMap, /rankRoutesByDistance/)
    assert.doesNotMatch(stopMap, /data-route-choice/)
    assert.doesNotMatch(stopMap, /formatRouteMeters/)
    assert.match(routeMap, /map\.touchZoom\.enable\(\)/)
    assert.doesNotMatch(stopMap, /data-map-heading-toggle/)
    assert.doesNotMatch(stopMap, /data-map-zoom/)
  })
})
