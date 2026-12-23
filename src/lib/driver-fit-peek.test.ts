import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  DRIVER_FIT_PEEK,
  driverFitPeekScroll,
  driverFitVisiblePeeks,
} from "./driver-fit-peek.ts"

const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const reveal = readFileSync(new URL("../components/stable-details.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const split = readFileSync(new URL("./driver-stop-split.ts", import.meta.url), "utf8")

describe("driver map resize keeps one collapsed card", () => {
  it("shows only one previous collapsed card above the map", () => {
    assert.equal(DRIVER_FIT_PEEK, 1)
    assert.equal(driverFitPeekScroll(180), 180)
    assert.equal(driverFitPeekScroll(-12), 0)
    assert.equal(
      driverFitVisiblePeeks({
        peekTops: [40, 78, 116],
        viewTop: 116,
        viewHeight: 640,
      }),
      1,
    )
  })

  it("does not leave two or three collapsed cards on screen after the map shrinks", () => {
    assert.equal(
      driverFitVisiblePeeks({
        peekTops: [8, 46, 84],
        viewTop: 84,
        viewHeight: 640,
      }),
      1,
    )
    assert.equal(
      driverFitVisiblePeeks({
        peekTops: [8, 46, 84],
        viewTop: 8,
        viewHeight: 640,
      }),
      3,
    )
  })

  it("places the open stop at the top of the screen instead of scrolling the stack to the bottom", () => {
    assert.match(reveal, /placeDriverFitPeek/)
    assert.doesNotMatch(reveal, /block: "end"/)
    assert.match(stack, /placeDriverFitPeek/)
    assert.match(split, /DRIVER_SPLIT_HANDLE/)
    assert.match(split, /driverFitMapHeight/)
  })

  it("does not scroll the page while the divider changes the map size", () => {
    assert.match(stack, /holdScroll/)
    assert.match(stack, /window\.scrollTo/)
    assert.match(stack, /preventDefault/)
    assert.match(stack, /setPointerCapture/)
  })

  it("keeps the next stops below so they move down without a page jump", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")
    assert.match(list, /data-driver-stop-row/)
    assert.doesNotMatch(css, /\[data-driver-stop-row\][^{]*\{[^}]*display:\s*none/)
    assert.doesNotMatch(stack, /100dvh/)
    assert.doesNotMatch(stack, /overflow-hidden/)
  })

  it("keeps the same one-card peek after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
    const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
    assert.match(stack, /onRoad/)
    assert.match(list, /DriverStopStack/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.match(reveal, /data-pickup/)
    assert.doesNotMatch(list, /b2b.*DriverStopStack|DriverStopStack.*b2b/i)
  })
})
