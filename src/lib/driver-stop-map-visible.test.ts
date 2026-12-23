import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { driverCustomerDeliveryStarted, driverStopMapShown } from "./driver-stop-map-visible.ts"

const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const confirm = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const map = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/delivery-proof-camera.tsx", import.meta.url), "utf8")
const onboard = readFileSync(new URL("../components/driver-onboard.tsx", import.meta.url), "utf8")

describe("driver stop map visibility", () => {
  it("hides the map only while morning goods are still being collected", () => {
    assert.equal(driverStopMapShown({ onRoad: false, deliveryStarted: false }), false)
    assert.equal(driverCustomerDeliveryStarted([{ pickup: "Heidbüchel", done: true }]), false)
    assert.equal(
      driverCustomerDeliveryStarted([
        { pickup: "Moss", done: true },
        { pickup: "", done: false },
      ]),
      false,
    )
  })

  it("shows the map during delivery even when morning-collect data is still present", () => {
    assert.equal(driverStopMapShown({ onRoad: false, deliveryStarted: true }), true)
    assert.equal(
      driverCustomerDeliveryStarted([
        { pickup: "Heidbüchel", done: true },
        { pickup: "", done: true },
        { pickup: "", done: false },
      ]),
      true,
    )
    assert.match(stack, /driverStopMapShown/)
    assert.match(stack, /deliveryStarted/)
    assert.match(goods, /delivering/)
  })

  it("keeps the map on the road after packing and bakery photos", () => {
    assert.equal(driverStopMapShown({ onRoad: true, deliveryStarted: false }), true)
    assert.equal(driverStopMapShown({ onRoad: true, deliveryStarted: true }), true)
  })

  it("keeps the map after a skipped stop, a reopened card, and an offline delivery mark", () => {
    assert.equal(
      driverCustomerDeliveryStarted([
        { pickup: "", done: true },
        { pickup: "", done: false },
      ]),
      true,
    )
    assert.match(goods, /readDeliveries/)
    assert.match(goods, /stopDelivered/)
    assert.match(stack, /details.open/)
  })

  it("uses the same map rule for B2B and B2C customer cards", () => {
    assert.match(list, /<DriverStopStack/)
    assert.match(list, /<DriverStopMap/)
    assert.doesNotMatch(list, /b2b.*driverStopMapShown|driverStopMapShown.*b2b/i)
  })

  it("keeps Go, pinch zoom, ETA, split bar, photo proof, and onboarding", () => {
    assert.match(confirm, /data-go=""/)
    assert.match(confirm, /openMaps\(destination\)/)
    assert.match(routeMap, /map\.touchZoom\.enable\(\)/)
    assert.match(routeMap, /touch-action:pan-y pinch-zoom/)
    assert.doesNotMatch(map, /data-map-heading-toggle/)
    assert.doesNotMatch(map, /Kurs/)
    assert.doesNotMatch(map, /data-route-leg/)
    assert.match(stack, /data-driver-split/)
    assert.match(camera, /DeliveryProofCamera|saveDeliveryProof/)
    assert.match(onboard, /data-driver-onboard/)
  })
})
