import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  courseBearing,
  driverHeading,
  formatPathLeg,
  keepRoadLine,
  followDriverCenter,
  mapRotation,
  normalizeCourse,
  pathIsStraight,
  pathMeters,
  pathTravelMinutes,
  routeHoldKey,
} from "./route-line.ts"

const straight: Array<[number, number]> = [
  [50.77, 6.08],
  [50.76, 6.1],
]
const road: Array<[number, number]> = [
  [50.77, 6.08],
  [50.768, 6.085],
  [50.764, 6.092],
  [50.76, 6.1],
]

describe("driver route line", () => {
  it("treats one point per stop as a straight line", () => {
    assert.equal(pathIsStraight(2, 2), true)
    assert.equal(pathIsStraight(4, 2), false)
  })

  it("keeps the road hook when the next GPS point is only a straight line", () => {
    const held = keepRoadLine({ key: "stop-13", line: road }, straight, 2, "stop-13")
    assert.deepEqual(held, road)
  })

  it("does not keep the old road after the driver opens the next stop", () => {
    const held = keepRoadLine({ key: "stop-13", line: road }, straight, 2, "stop-14")
    assert.deepEqual(held, straight)
  })

  it("shows a new road as soon as it arrives", () => {
    const next: Array<[number, number]> = [
      [50.771, 6.081],
      [50.769, 6.086],
      [50.765, 6.093],
      [50.76, 6.1],
    ]
    assert.deepEqual(keepRoadLine({ key: "stop-13", line: road }, next, 2, "stop-13"), next)
  })

  it("holds the stop map on the destination, not on the moving driver point", () => {
    assert.equal(
      routeHoldKey([
        { id: "driver" },
        { id: "stop-13" },
      ]),
      "stop-13",
    )
  })

  it("measures the road to the next stop and turns it into driving time", () => {
    const short: Array<[number, number]> = [
      [50.77, 6.08],
      [50.771, 6.08],
    ]
    const roadLeg: Array<[number, number]> = [
      [50.77, 6.08],
      [50.78, 6.09],
      [50.79, 6.1],
    ]
    assert.equal(pathMeters([]), 0)
    assert.equal(pathMeters([short[0]!]), 0)
    assert.equal(pathMeters(short) > 100, true)
    assert.equal(pathMeters(short) < 200, true)
    assert.equal(pathMeters(roadLeg) > pathMeters(short), true)
    assert.equal(pathTravelMinutes(short), 1)
    assert.equal(pathTravelMinutes(roadLeg) > pathTravelMinutes(short), true)
    assert.equal(formatPathLeg([]), "")
    assert.match(formatPathLeg(short), /^\d+ m · 1 min$/)
    assert.match(formatPathLeg(roadLeg), /km · \d+ min$/)
  })

  it("turns the map so the driver's course points up", () => {
    assert.equal(Math.round(courseBearing([50, 6], [51, 6])), 0)
    assert.equal(Math.round(courseBearing([50, 6], [50, 7])), 90)
    assert.equal(Math.round(courseBearing([50, 6], [49, 6])), 180)
    assert.equal(Math.round(normalizeCourse(courseBearing([50, 6], [50, 5]))), 270)
    assert.equal(normalizeCourse(-90), 270)
    assert.equal(driverHeading({ heading: 90, previous: null, current: null }), 90)
    assert.equal(driverHeading({ heading: null, previous: null, current: [50, 6] }), null)
    assert.equal(
      driverHeading({ heading: null, previous: [50, 6], current: [50.00001, 6] }),
      null,
    )
    assert.equal(
      Math.round(driverHeading({ heading: null, previous: [50, 6], current: [50.01, 6] }) ?? -1),
      0,
    )
    assert.equal(driverHeading({ heading: Number.NaN, previous: [50, 6], current: [51, 6] }), 0)
    assert.equal(mapRotation("north", 90), 0)
    assert.equal(mapRotation("heading", null), 0)
    assert.equal(mapRotation("heading", 90), -90)
  })

  it("keeps the driver location in the center of the stop map", () => {
    assert.equal(followDriverCenter(null), null)
    assert.deepEqual(followDriverCenter({ latitude: 50.77, longitude: 6.08 }), [50.77, 6.08])
    const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
    const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
    assert.match(stopMap, /watchPosition/)
    assert.match(stopMap, /follow=\{here\}/)
    assert.match(stopMap, /mapRotation\("heading"/)
    assert.doesNotMatch(stopMap, /data-map-heading-toggle/)
    assert.doesNotMatch(stopMap, /Kurs/)
    assert.match(routeMap, /function FollowDriver/)
    assert.match(routeMap, /setView/)
    assert.match(routeMap, /followDriverCenter/)
    assert.match(routeMap, /follow \? <FollowDriver/)
    assert.match(routeMap, /follow \? null : <FitToPoints/)
    assert.match(routeMap, /\/brand\/brotli-mark\.png/)
  })

  it("asks the stop map and the route line to keep the road while the driver moves", () => {
    const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
    const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
    assert.match(stopMap, /osrmDrivingRoutes/)
    assert.match(stopMap, /keepRoadLine/)
    assert.doesNotMatch(stopMap, /formatPathLeg/)
    assert.doesNotMatch(stopMap, /data-route-leg/)
    assert.match(routeMap, /data-route-leg/)
    assert.match(routeMap, /keepRoadLine/)
    assert.match(routeMap, /invalidateSize/)
    assert.match(routeMap, /routeHoldKey/)
    assert.match(stopMap, /driverHeading/)
    assert.match(stopMap, /mapRotation/)
    assert.match(stopMap, /data-map-heading/)
    assert.doesNotMatch(stopMap, /data-map-heading-toggle/)
    assert.match(routeMap, /data-map-rotation/)
  })
})
