import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { DRIVER_SCROLL, driverScrollTarget, goScroll } from "./driver-scroll.ts"

describe("driver action scroll", () => {
  it("centers the Go button smoothly", () => {
    assert.equal(driverScrollTarget(true, false), "go")
    assert.equal(DRIVER_SCROLL.behavior, "smooth")
    assert.equal(DRIVER_SCROLL.block, "center")
  })

  it("centers Bestätigen the same way when that is the button", () => {
    assert.equal(driverScrollTarget(false, true), "confirm")
    assert.equal(DRIVER_SCROLL.block, "center")
  })

  it("keeps the order card on screen when neither button is drawn yet", () => {
    assert.equal(driverScrollTarget(false, false), "card")
  })

  it("prefers Go while both buttons are present", () => {
    assert.equal(driverScrollTarget(true, true), "go")
  })


  it("uses an ordinary scroll for a card with one item", () => {
    const plan = goScroll({
      itemCount: 1,
      cardHeight: 900,
      viewHeight: 800,
      headerTop: 600,
      goTop: 1400,
      goHeight: 48,
      scrollTop: 0,
    })
    assert.equal(plan.kind, "nearest")
  })

  it("centers Go on a tall card and keeps the client name on screen", () => {
    const plan = goScroll({
      itemCount: 8,
      cardHeight: 520,
      viewHeight: 800,
      headerTop: 180,
      goTop: 500,
      goHeight: 48,
      scrollTop: 100,
    })
    assert.equal(plan.kind, "center-go")
    if (plan.kind !== "center-go") return
    const delta = plan.top - 100
    assert.equal(180 - delta >= 8, true)
    assert.equal(500 + 24 - delta, 400)
  })

  it("stops the scroll before a very long card hides the client name", () => {
    const plan = goScroll({
      itemCount: 12,
      cardHeight: 1400,
      viewHeight: 800,
      headerTop: 40,
      goTop: 1200,
      goHeight: 48,
      scrollTop: 50,
    })
    assert.equal(plan.kind, "center-go")
    if (plan.kind !== "center-go") return
    assert.equal(plan.top, 82)
    assert.equal(40 - (plan.top - 50), 8)
  })

  it("leaves delivered stops in the driver list for scrolling back", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")
    assert.match(list, /stop-done opacity-100 border-0/)
    assert.doesNotMatch(css, /data-driver-stop-row[^{]*display:\s*none/)
    assert.match(css, /details\.stop-done/)
  })

  it("does not specially center a short card that has several items", () => {
    const plan = goScroll({
      itemCount: 3,
      cardHeight: 280,
      viewHeight: 800,
      headerTop: 100,
      goTop: 300,
      goHeight: 48,
      scrollTop: 0,
    })
    assert.equal(plan.kind, "nearest")
  })
})
