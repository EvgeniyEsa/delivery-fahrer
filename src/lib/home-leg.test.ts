import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { holdDayForHome, homeCardAction, homePromptOpen, showHomeLeg } from "./home-leg.ts"

describe("home card after the last client", () => {
  it("shows Go and does not open the map by itself", () => {
    assert.equal(homeCardAction({ arrived: false, hasPhoto: false }), "go")
    assert.equal(homeCardAction({ arrived: false, hasPhoto: true }), "go")
  })

  it("changes Go to the odometer photo once the driver is home", () => {
    assert.equal(homeCardAction({ arrived: true, hasPhoto: false }), "photo")
  })

  it("asks for the meter readings after the photo, before the statistics", () => {
    assert.equal(homeCardAction({ arrived: true, hasPhoto: true }), "readings")
  })

  it("keeps the home address as the last row on a live day, including after a reopen", () => {
    const home = { address: "Wolferskaul 4, 52078 Aachen", settled: false, liveDay: true }
    assert.equal(showHomeLeg(home), true)
    assert.equal(showHomeLeg({ ...home, settled: true }), false)
    assert.equal(showHomeLeg({ ...home, liveDay: false }), false)
    assert.equal(showHomeLeg({ ...home, address: "  " }), false)
  })

  it("stays on the finished day until the driver closes the shift at home", () => {
    assert.equal(holdDayForHome(true, false), true)
    assert.equal(holdDayForHome(true, true), false)
    assert.equal(holdDayForHome(false, false), false)
  })

  it("keeps the home window open until the driver closes it", () => {
    const open = { showHome: true, finished: true, dismissed: false }
    assert.equal(homePromptOpen(open), true)
    assert.equal(homePromptOpen({ ...open, dismissed: true }), false)
    assert.equal(homePromptOpen({ ...open, finished: false }), false)
    assert.equal(homePromptOpen({ ...open, showHome: false }), false)
  })
})
