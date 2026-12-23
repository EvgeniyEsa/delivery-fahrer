import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  DRIVER_SPLIT_HANDLE,
  DRIVER_SPLIT_MAX,
  DRIVER_SPLIT_MIN,
  clampDriverSplit,
  clampSplitForFullCard,
  driverSplitFromDrag,
  goodsSwipeCloses,
} from "./driver-stop-split.ts"

const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/driver-stop-goods.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")

describe("driver map and card split", () => {
  it("keeps both panes visible after a drag", () => {
    assert.equal(clampDriverSplit(0.01), DRIVER_SPLIT_MIN)
    assert.equal(clampDriverSplit(0.99), DRIVER_SPLIT_MAX)
    assert.equal(clampDriverSplit(Number.NaN), 0.55)
  })

  it("lets a finger drag the divider left and right", () => {
    const widerMap = driverSplitFromDrag({
      startRatio: 0.5,
      startX: 100,
      startY: 200,
      x: 180,
      y: 204,
      width: 320,
      height: 640,
    })
    const widerCard = driverSplitFromDrag({
      startRatio: 0.5,
      startX: 100,
      startY: 200,
      x: 20,
      y: 198,
      width: 320,
      height: 640,
    })
    assert.equal(widerMap > 0.5, true)
    assert.equal(widerCard < 0.5, true)
  })

  it("also lets a finger drag the divider up and down", () => {
    const widerMap = driverSplitFromDrag({
      startRatio: 0.5,
      startX: 100,
      startY: 200,
      x: 102,
      y: 280,
      width: 320,
      height: 640,
    })
    const widerCard = driverSplitFromDrag({
      startRatio: 0.5,
      startX: 100,
      startY: 200,
      x: 98,
      y: 120,
      width: 320,
      height: 640,
    })
    assert.equal(widerMap > 0.5, true)
    assert.equal(widerCard < 0.5, true)
  })

  it("does not shrink the open card into a cropped pane", () => {
    assert.equal(clampSplitForFullCard(0.78, 400, 640) < 0.78, true)
    assert.equal(clampSplitForFullCard(0.4, 200, 640), 0.4)
    assert.equal(clampSplitForFullCard(0.7, 0, 640), 0.7)
  })

  it("ignores a drag when the pane has no size", () => {
    assert.equal(
      driverSplitFromDrag({
        startRatio: 0.4,
        startX: 0,
        startY: 0,
        x: 40,
        y: 0,
        width: 0,
        height: 0,
      }),
      0.4,
    )
  })

  it("puts a touch-sized divider between the map and the customer card", () => {
    assert.equal(DRIVER_SPLIT_HANDLE, 6)
    assert.match(stack, /data-driver-split/)
    assert.match(stack, /role="separator"/)
    assert.match(stack, /driverFitMapFromDrag/)
    assert.match(stack, /DRIVER_SPLIT_HANDLE/)
    assert.match(stack, /touch-none/)
    const mapAt = stack.indexOf("data-driver-split-map")
    const splitAt = stack.indexOf('data-driver-split=""')
    const cardAt = stack.indexOf("data-driver-stop-card")
    assert.equal(mapAt > 0, true)
    assert.equal(splitAt > mapAt, true)
    assert.equal(cardAt > splitAt, true)
    assert.match(stack, /driverFitMapHeight/)
  })

  it("keeps Bestätigen on the customer card and leaves Google Maps Go off that card", () => {
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    const confirm = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    const actions = goods.slice(goods.indexOf("export function CustomerStopActions"))
    assert.doesNotMatch(actions, /GoHoldButton/)
    assert.doesNotMatch(actions, /showCustomerGo/)
    assert.match(actions, /ConfirmStopButton/)
    assert.match(confirm, /data-confirm-too-far/)
  })

  it("closes Waren with the button and with a downward swipe", () => {
    assert.equal(goodsSwipeCloses({ startY: 10, y: 70, startX: 20, x: 22 }), true)
    assert.equal(goodsSwipeCloses({ startY: 10, y: 30, startX: 20, x: 22 }), false)
    assert.equal(goodsSwipeCloses({ startY: 10, y: 80, startX: 20, x: 120 }), false)
    assert.match(goods, /data-stop-goods-collapse/)
    assert.match(goods, /stopGoodsClose/)
    assert.match(goods, /goodsSwipeCloses/)
    assert.match(goods, /setOpen\(false\)/)
  })

  it("hides the customer map while goods are being collected and opens the current list", () => {
    assert.match(stack, /useCollectedOnRoad/)
    assert.match(stack, /onRoad/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /DriverCollectCards/)
  })

  it("keeps the divider after a skipped stop, a reopened card, and a bakery photo stop", () => {
    const reveal = readFileSync(new URL("../components/stable-details.tsx", import.meta.url), "utf8")
    const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
    assert.match(stack, /details.open/)
    assert.match(reveal, /data-driver-fit/)
    assert.match(list, /data-pickup/)
    assert.match(camera, /invoice/)
    assert.match(list, /BakeryNoteCamera/)
    assert.equal(list.includes("<DriverStopStack"), true)
  })

  it("uses the same Waren fold and divider for B2B and B2C customer cards", () => {
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /CustomerStopActions/)
    assert.doesNotMatch(list, /b2b.*DriverStopGoods|DriverStopGoods.*b2b/i)
    assert.match(goods, /data-stop-goods-collapse/)
    assert.match(stack, /data-driver-split=""/)
  })

  it("does not clip the open goods list or let the next stop cover it", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")
    assert.doesNotMatch(goods, /max-h-\[42dvh\]/)
    assert.match(goods, /data-stop-goods-list/)
    assert.match(stack, /data-card-open/)
    assert.match(stack, /driverStopMapShown/)
    assert.match(list, /data-driver-stop-row/)
    assert.match(css, /\[data-driver-stop-row\][\s\S]*overflow: visible/)
  })

  it("still collapses Waren and keeps the divider when the phone is offline", () => {
    const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
    assert.match(tour, /offline/)
    assert.match(goods, /setOpen\(false\)/)
    assert.match(stack, /onPointerMove=\{moveDrag\}/)
    assert.match(stack, /setPointerCapture/)
  })
})
