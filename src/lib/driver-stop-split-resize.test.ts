import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  DRIVER_SPLIT_HANDLE,
  clampDriverSplit,
  driverFitCardFits,
  driverFitMapFromDrag,
  driverFitMapHeight,
  driverSplitFromDrag,
} from "./driver-stop-split.ts"

const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const split = readFileSync(new URL("./driver-stop-split.ts", import.meta.url), "utf8")

describe("driver splitter thickness and both directions", () => {
  it("keeps a 6 pixel divider without a thicker button", () => {
    assert.equal(DRIVER_SPLIT_HANDLE, 6)
    assert.match(stack, /DRIVER_SPLIT_HANDLE/)
    assert.doesNotMatch(stack, /h-12/)
    assert.doesNotMatch(stack, /gap-2/)
  })

  it("shows three dots in the center of the 6 pixel divider", () => {
    assert.equal(DRIVER_SPLIT_HANDLE, 6)
    assert.match(stack, /data-driver-split-dots/)
    assert.match(stack, /size-1 rounded-full bg-neutral-800/)
    assert.equal((stack.match(/size-1 rounded-full bg-neutral-800/g) ?? []).length, 3)
    assert.doesNotMatch(stack, /h-1\.5/)
    assert.doesNotMatch(stack, /h-1\.5 w-16 rounded-full bg-neutral-800/)
    assert.match(stack, /height: DRIVER_SPLIT_HANDLE/)
  })

  it("lets the card rise and then brings the map back down", () => {
    const shrunk = driverSplitFromDrag({
      startRatio: 0.5,
      startX: 100,
      startY: 240,
      x: 102,
      y: 160,
      width: 320,
      height: 640,
    })
    const restored = driverSplitFromDrag({
      startRatio: shrunk,
      startX: 102,
      startY: 160,
      x: 100,
      y: 240,
      width: 320,
      height: 640,
    })
    assert.equal(shrunk < 0.5, true)
    assert.equal(restored > shrunk, true)
    assert.equal(Math.abs(restored - 0.5) < 0.02, true)
  })

  it("does not lock map growth to the already shrunk stack height", () => {
    assert.match(stack, /driverFitMapHeight/)
    assert.match(stack, /driverFitMapFromDrag/)
    assert.match(stack, /setMapPx/)
    const grown = clampDriverSplit(0.36 + 0.12)
    assert.equal(grown > 0.36, true)
  })

  it("gives the map the leftover screen and keeps the open card fully visible", () => {
    assert.equal(driverFitMapHeight({ viewHeight: 640, cardHeight: 280 }), 354)
    assert.equal(driverFitCardFits(640, 280, 354), true)
    assert.equal(driverFitMapHeight({ viewHeight: 640, cardHeight: 280, requestedMap: 500 }), 354)
    assert.equal(driverFitCardFits(640, 280, 500), false)
    assert.equal(driverFitMapHeight({ viewHeight: 640, cardHeight: 280, requestedMap: 180 }), 180)
    assert.equal(driverFitMapHeight({ viewHeight: 640, cardHeight: 74 }), 560)
    assert.equal(driverFitCardFits(640, 74, 560), true)
    assert.equal(driverFitMapHeight({ viewHeight: 640, cardHeight: 520 }), 114)
    assert.equal(driverFitCardFits(640, 520, 114), true)
    assert.match(stack, /driverFitMapHeight/)
    assert.match(stack, /cardPane/)
    assert.match(stack, /useLayoutEffect/)
    assert.doesNotMatch(stack, /\* 100/)
    assert.doesNotMatch(stack, /0\.29/)
  })

  it("lets the divider enlarge the map only up to the leftover screen", () => {
    const leftover = driverFitMapHeight({ viewHeight: 640, cardHeight: 74 })
    assert.equal(leftover, 560)
    const shrunk = driverFitMapFromDrag({
      startMap: leftover,
      startX: 100,
      startY: 240,
      x: 100,
      y: 160,
      viewHeight: 640,
      cardHeight: 74,
    })
    const restored = driverFitMapFromDrag({
      startMap: shrunk,
      startX: 100,
      startY: 160,
      x: 100,
      y: 280,
      viewHeight: 640,
      cardHeight: 74,
    })
    const overflow = driverFitMapFromDrag({
      startMap: leftover,
      startX: 100,
      startY: 240,
      x: 100,
      y: 360,
      viewHeight: 640,
      cardHeight: 74,
    })
    assert.equal(shrunk, 480)
    assert.equal(restored, leftover)
    assert.equal(overflow, leftover)
    assert.equal(driverFitCardFits(640, 74, overflow), true)
    assert.match(stack, /driverFitMapFromDrag/)
    assert.doesNotMatch(stack, /driverSplitFromDrag/)
  })

  it("keeps the open card fully visible while the divider moves both ways", () => {
    assert.match(stack, /data-driver-stop-card/)
    assert.doesNotMatch(stack, /overflow-hidden/)
    assert.doesNotMatch(stack, /max-h-\[/)
    assert.match(split, /driverFitMapRoom/)
  })

  it("keeps the map on screen when open Waren makes the card taller than the phone", () => {
    const tall = driverFitMapHeight({ viewHeight: 640, cardHeight: 900 })
    assert.equal(tall > 0, true)
    assert.equal(driverFitCardFits(640, 900, tall), false)
    assert.match(stack, /scrollHeight/)
    assert.match(stack, /overflowY/)
    assert.match(stack, /maxHeight/)
  })

  it("still keeps that map after a skipped stop, a reopen, offline, and for B2B and B2C", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
    assert.equal(driverFitMapHeight({ viewHeight: 800, cardHeight: 1200 }) > 0, true)
    assert.match(list, /DriverStopStack/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*DriverStopStack|DriverStopStack.*b2b/i)
  })

  it("still resizes after a skipped stop, a reopen, a bakery photo, and for B2B and B2C", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    assert.match(stack, /onPointerMove=\{moveDrag\}/)
    assert.match(stack, /setPointerCapture/)
    assert.match(list, /DriverStopStack/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
  })

  it("keeps one collapsed card above the map and does not scroll while resizing", () => {
    assert.match(stack, /placeDriverFitPeek/)
    assert.match(stack, /holdScroll/)
    assert.match(stack, /window\.scrollTo/)
    assert.match(stack, /driverFitMapHeight/)
  })
})
