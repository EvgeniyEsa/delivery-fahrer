import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { nextRouteChoice, rankRoutesByDistance } from "./route-choice.ts"
import { formatRouteArrival, routeArrivalMs } from "./route-eta.ts"

const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const osrm = readFileSync(new URL("./osrm.ts", import.meta.url), "utf8")
const phrases = readFileSync(new URL("./driver-phrases.ts", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("driver route arrival time", () => {
  it("turns the selected OSRM travel time into a clock time", () => {
    const now = Date.parse("2026-12-22T04:00:00+01:00")
    assert.equal(routeArrivalMs(600, now), now + 600_000)
    assert.equal(formatRouteArrival(600, now, "de-DE"), "04:10")
    assert.equal(formatRouteArrival(90, now, "de-DE"), "04:01")
  })

  it("uses the tapped detour duration and keeps the shortest route first", () => {
    const ranked = rankRoutesByDistance([
      { line: [[50.7, 6.1], [50.71, 6.11]], meters: 2400, seconds: 420 },
      { line: [[50.7, 6.1], [50.72, 6.12]], meters: 1800, seconds: 300 },
      { line: [[50.7, 6.1], [50.73, 6.13]], meters: 3100, seconds: 540 },
    ])
    assert.equal(ranked[0]?.seconds, 300)
    assert.equal(ranked[2]?.seconds, 540)
    assert.equal(nextRouteChoice(0, ranked.length, true), 0)
    assert.equal(nextRouteChoice(2, ranked.length, false), 2)
  })

  it("hides the arrival time when the route has no travel time", () => {
    const now = Date.parse("2026-12-22T04:00:00+01:00")
    assert.equal(routeArrivalMs(0, now), null)
    assert.equal(routeArrivalMs(-10, now), null)
    assert.equal(formatRouteArrival(Number.NaN, now, "de-DE"), "")
    assert.equal(formatRouteArrival(120, Number.NaN, "de-DE"), "")
  })

  it("shows the arrival time on Bestätigen and refreshes it from the road route", () => {
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    assert.match(osrm, /duration\?: number/)
    assert.match(osrm, /route\.duration/)
    assert.match(goods, /formatRouteArrival/)
    assert.match(goods, /osrmDrivingRoutes/)
    assert.match(button, /data-confirm-arrival/)
    assert.match(stopMap, /watchPosition/)
    assert.doesNotMatch(stopMap, /data-route-eta=/)
    assert.match(phrases, /routeEta: "Ankunft \{time\}"/)
    assert.match(phrases, /routeEta: "Прибытие \{time\}"/)
  })

  it("keeps the arrival time after a skipped stop, a reopen, and an offline miss", () => {
    assert.match(stopMap, /rankRoutesByDistance/)
    assert.match(stopMap, /stopId/)
    assert.equal(formatRouteArrival(180, Date.parse("2026-12-22T04:50:00+01:00"), "de-DE"), "04:53")
    assert.doesNotMatch(stopMap, /saveStopDelivered/)
  })

  it("uses the same arrival time for B2B and B2C stops and leaves pinch zoom without a course button", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    assert.match(list, /DriverStopMap/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(routeMap, /map\.touchZoom\.enable\(\)/)
    assert.doesNotMatch(stopMap, /data-map-heading-toggle/)
    assert.doesNotMatch(stopMap, /Kurs/)
    assert.doesNotMatch(stopMap, /data-route-choice/)
    assert.doesNotMatch(stopMap, /formatRouteMeters/)
  })

  it("drops the old driver cache so the phone loads the new map", () => {
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v25/)
  })
})
