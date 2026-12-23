import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { ARRIVED_METERS } from "./arrived.ts"

const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const map = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const go = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const fill = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")

describe("Fahrer stop map", () => {
  it("puts the route map above the whole customer card", () => {
    const mapAt = stack.indexOf("data-driver-split-map")
    const cardAt = stack.indexOf("data-driver-stop-card")
    assert.equal(mapAt > 0, true)
    assert.equal(cardAt > mapAt, true)
    assert.match(stack, /flex flex-col/)
    assert.match(stack, /data-driver-split-map/)
    assert.match(list, /<DriverStopStack/)
    assert.match(list, /map=\{/)
    assert.match(list, /card=\{/)
    assert.equal(list.includes("<DriverStopMap") && list.indexOf("<DriverStopMap") < list.indexOf("<StableDetails"), true)
    assert.equal(list.includes("lg:grid-cols-2"), false)
    assert.equal(list.includes("sm:flex-row"), false)
  })

  it("shows a route preview without voice navigation and leaves Go on the outside map", () => {
    assert.match(map, /data-driver-stop-map/)
    assert.match(map, /RouteMap/)
    assert.doesNotMatch(map, /speechSynthesis/)
    assert.doesNotMatch(map, /openMaps/)
    assert.match(go, /openMaps\(destination\)/)
  })

  it("follows the driver location and keeps that point in the center", () => {
    assert.match(map, /watchPosition/)
    assert.match(map, /follow=\{here\}/)
    assert.match(map, /mapRotation\("heading"/)
  })

  it("keeps the travel heading and removes the course button", () => {
    assert.match(map, /driverHeading/)
    assert.match(map, /mapRotation\("heading"/)
    assert.doesNotMatch(map, /data-map-heading-toggle/)
    assert.doesNotMatch(map, /Kurs/)
    assert.doesNotMatch(map, /Nord/)
    assert.doesNotMatch(map, /setMode/)
  })

  it("draws the driver location with the brand pin instead of a round dot", () => {
    const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
    assert.match(map, /id: "driver"/)
    assert.match(routeMap, /point\.id === "driver"/)
    assert.match(routeMap, /\/brand\/brotli-mark\.png/)
    assert.match(routeMap, /data-driver-mark/)
    assert.match(routeMap, /data-driver-mark-outline/)
    assert.match(routeMap, /drop-shadow\([^)]*#fff/)
    assert.doesNotMatch(routeMap, /point\.id === "driver"[\s\S]{0,200}border-radius:9999px/)
  })

  it("keeps the stop map at the previous card height above the customer card", () => {
    assert.doesNotMatch(stack, /data-driver-nav/)
    assert.doesNotMatch(stack, /h-\[66\.666dvh\]/)
    assert.match(list, /<StopItems/)
  })

  it("lets the customer card set its height and gives the leftover screen to the map", () => {
    assert.doesNotMatch(stack, /100dvh/)
    assert.match(stack, /driverFitMapHeight/)
    assert.match(stack, /data-driver-split-map/)
    assert.match(stack, /data-driver-fit/)
    assert.match(map, /h-full/)
    assert.doesNotMatch(map, /h-\[42dvh\]/)
    assert.doesNotMatch(map, /h-56/)
    assert.doesNotMatch(map, /h-\[66\.666dvh\]/)
    assert.match(fill, /data-confirm/)
    assert.match(fill, /data-stop-distance/)
    assert.match(fill, /confirmOdometerText/)
    assert.match(list, /data-stop-note/)
    assert.match(list, /data-stop-address/)
    assert.match(list, /CustomerStopActions/)
  })

  it("keeps customer goods collapsed and lets the driver open the list", () => {
    const fold = readFileSync(new URL("../components/driver-stop-goods.tsx", import.meta.url), "utf8")
    assert.match(list, /DriverCustomerGoods/)
    assert.match(fold, /data-stop-goods/)
    assert.match(fold, /data-stop-goods-toggle/)
    assert.match(fold, /aria-expanded/)
    assert.match(fold, /stopGoods/)
    assert.match(fold, /useState\(startOpen\)/)
    assert.match(fold, /startOpen = false/)
    assert.match(list, /BakeryNoteCamera/)
    const customerGoods = list.slice(list.lastIndexOf("<DriverCustomerGoods"), list.lastIndexOf("</DriverCustomerGoods>"))
    assert.match(customerGoods, /<StopItems/)
  })

  it("fits the open customer stack on the screen instead of scrolling to Go", () => {
    const reveal = readFileSync(new URL("../components/stable-details.tsx", import.meta.url), "utf8")
    const confirm = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
    assert.match(reveal, /data-driver-fit/)
    assert.match(reveal, /placeDriverFitPeek/)
    assert.match(stack, /data-driver-fit/)
    assert.doesNotMatch(confirm, /scrollIntoView/)
    assert.match(routeMap, /ResizeObserver/)
    assert.match(routeMap, /invalidateSize/)
  })

  it("shifts the open card up so Bestätigen stays on the screen without scrolling", () => {
    const reveal = readFileSync(new URL("../components/stable-details.tsx", import.meta.url), "utf8")
    assert.doesNotMatch(stack, /100dvh/)
    assert.match(stack, /driverFitMapHeight/)
    assert.match(reveal, /placeDriverFitPeek/)
    assert.doesNotMatch(reveal, /block: "end"/)
    assert.match(reveal, /data-driver-stop-stack/)
    assert.match(fill, /data-confirm/)
    assert.match(fill, /confirmOdometerText/)
  })

  it("keeps the open customer name fully visible", () => {
    const page = readFileSync(new URL("../app/driver/page.tsx", import.meta.url), "utf8")
    assert.match(list, /data-driver-stop-row/)
    assert.match(list, /data-driver-chrome/)
    assert.match(page, /data-driver-chrome/)
    assert.match(list, /group-open:whitespace-normal/)
    assert.doesNotMatch(list, /group-open:truncate/)
  })

  it("keeps later stops on the page so the driver can scroll to the next customer", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")
    assert.doesNotMatch(css, /\[data-driver-stop-row\]:not\(:has\(\[data-driver-fit\]\)\)/)
    assert.doesNotMatch(css, /\[data-driver-stop-row\]:has\(~ \[data-driver-stop-row\]:has\(\[data-driver-fit\]\)\)/)
    assert.doesNotMatch(stack, /overflow-hidden/)
    assert.match(stack, /touch-pan-y/)
  })

  it("lets a vertical swipe on the open stop map scroll the customer list", () => {
    const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
    assert.match(map, /follow=\{here\}/)
    assert.match(map, /pageScroll/)
    assert.match(routeMap, /pageScroll/)
    assert.match(routeMap, /touch-pan-y/)
    assert.match(routeMap, /touchAction = "pan-y pinch-zoom"/)
    assert.match(routeMap, /follow \? <FollowDriver/)
    assert.doesNotMatch(routeMap, /interactive \? "touch-none"/)
  })

  it("lets the driver pinch the stop map with two fingers and keeps that zoom", () => {
    const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
    assert.match(routeMap, /map\.touchZoom\.enable\(\)/)
    assert.doesNotMatch(routeMap, /map\.touchZoom\.disable\(\)/)
    assert.match(routeMap, /touch-action:pan-y pinch-zoom/)
    assert.match(routeMap, /panTo/)
    assert.doesNotMatch(map, /data-map-zoom/)
    assert.doesNotMatch(map, /zoomIn|zoomOut|ZoomControl/)
    assert.doesNotMatch(routeMap, /zoomIn|zoomOut|ZoomControl|data-map-zoom/)
    assert.doesNotMatch(map, /data-map-heading-toggle/)
  })

  it("keeps delivered stops in the list so the driver can scroll back to them", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")
    const scroll = readFileSync(new URL("./driver-scroll.ts", import.meta.url), "utf8")
    assert.match(list, /stop-done/)
    assert.match(list, /routeStops\.map/)
    assert.match(list, /const delivered = isDone\(stop\)/)
    assert.doesNotMatch(css, /\[data-driver-stop-row\][^{]*\{[^}]*display:\s*none/)
    assert.match(css, /details\.stop-done \{[\s\S]*background-color: #fbfbfa/)
    assert.match(css, /details\.stop-done \{[\s\S]*color: #a3a3a3/)
    assert.match(scroll, /driverScrollTarget/)
  })

  it("keeps Waren collapsed at first and leaves Bestätigen without the customer Go button", () => {
    const fold = readFileSync(new URL("../components/driver-stop-goods.tsx", import.meta.url), "utf8")
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    assert.match(fold, /useState\(startOpen\)/)
    assert.match(fold, /startOpen = false/)
    assert.match(fold, /StopGoodsOpenContext|goodsOpen/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /CustomerStopActions/)
    assert.match(goods, /ConfirmStopButton/)
    const actions = goods.slice(goods.indexOf("export function CustomerStopActions"))
    assert.doesNotMatch(actions, /GoHoldButton/)
    assert.doesNotMatch(actions, /showCustomerGo/)
    assert.match(actions, /ConfirmStopButton/)
  })

  it("keeps the 40 meter confirm and the green Bestätigen fill", () => {
    assert.equal(ARRIVED_METERS, 40)
    assert.match(fill, /bg-green-600/)
    assert.match(fill, /confirmPressAction/)
    assert.match(fill, /data-confirm-too-far/)
    assert.doesNotMatch(fill, /disabled=\{!arrived\}/)
  })
})
