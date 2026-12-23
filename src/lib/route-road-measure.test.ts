import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { measureOrderedRoute } from "./route-straight.ts"
import { routeNeedsRoadMeasure } from "./route-plan.ts"

const stops = [
  { id: "a", address: "A", latitude: 50.775, longitude: 6.084 },
  { id: "b", address: "B", latitude: 50.768, longitude: 6.105 },
  { id: "c", address: "C", latitude: 50.76, longitude: 6.13 },
]

describe("straight route is measured along roads again", () => {
  it("asks for a road measure when a straight line already has one point per stop", () => {
    const straight = measureOrderedRoute(stops)
    assert.equal(straight.roadRoute, false)
    assert.ok(straight.geometry && straight.geometry.coordinates.length > 1)
    assert.equal(
      routeNeedsRoadMeasure(straight.geometry.coordinates.length, straight.roadRoute),
      true,
    )
  })

  it("asks for a road measure when the saved line is empty", () => {
    assert.equal(routeNeedsRoadMeasure(0, false), true)
    assert.equal(routeNeedsRoadMeasure(1, false), true)
    assert.equal(routeNeedsRoadMeasure(0, true), true)
    assert.equal(routeNeedsRoadMeasure(1, true), true)
  })

  it("leaves a road route alone", () => {
    assert.equal(routeNeedsRoadMeasure(1173, true), false)
    assert.equal(routeNeedsRoadMeasure(2, true), false)
  })

  it("rebuilds the planner line when the kept route is still straight", () => {
    const planner = readFileSync(new URL("../components/delivery-planner.tsx", import.meta.url), "utf8")
    assert.match(planner, /routeNeedsRoadMeasure\(plan\.geometry\.length, plan\.roadRoute\)/)
    assert.doesNotMatch(planner, /plan\.geometry\.length > 1 \|\| !mapboxToken/)
    assert.match(planner, /remeasureDeliveries\(stops\)/)
    assert.match(planner, /roadRoute: result\.roadRoute/)
  })

  it("writes the road line back when that day already has a saved route", () => {
    const planner = readFileSync(new URL("../components/delivery-planner.tsx", import.meta.url), "utf8")
    assert.match(planner, /result\.roadRoute && storedPlans\[plan\.deliveryDate/)
    assert.match(planner, /saveDeliveryRoute\(/)
  })

  it("keeps the straight line on screen when the road measure fails", () => {
    const planner = readFileSync(new URL("../components/delivery-planner.tsx", import.meta.url), "utf8")
    assert.match(planner, /if \(!result\.ok\) return/)
    assert.match(planner, /measuredWithoutMail\.current === orderKey/)
  })
})
