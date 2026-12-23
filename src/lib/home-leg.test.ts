import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { holdDayForHome, homeArrived, homeCardAction, homePromptOpen, showHomeLeg } from "./home-leg.ts"

describe("home card after the last client", () => {
  it("shows Go and does not open the map by itself", () => {
    assert.equal(homeCardAction({ arrived: false, hasPhoto: false }), "go")
  })

  it("changes Go to Ich bin zu Hause once the driver is within 40 meters", () => {
    assert.equal(homeArrived(40), true)
    assert.equal(homeArrived(0), true)
    assert.equal(homeArrived(41), false)
    assert.equal(homeArrived(2730), false)
    assert.equal(homeArrived(null), false)
    assert.equal(homeCardAction({ arrived: true, hasPhoto: false }), "photo")
  })

  it("keeps Go while the phone is farther than 40 meters or the distance is unknown", () => {
    assert.equal(homeCardAction({ arrived: homeArrived(41), hasPhoto: false }), "go")
    assert.equal(homeCardAction({ arrived: homeArrived(null), hasPhoto: false }), "go")
  })

  it("asks for the meter readings after the photo, before the statistics", () => {
    assert.equal(homeCardAction({ arrived: true, hasPhoto: true }), "readings")
    assert.equal(homeCardAction({ arrived: false, hasPhoto: true }), "readings")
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

describe("home card on the driver page", () => {
  const home = readFileSync(new URL("../components/driver-cheer.tsx", import.meta.url), "utf8")

  it("shows the live meters to the home address", () => {
    assert.match(home, /data-home-distance/)
    assert.match(home, /stopDistance/)
    assert.match(home, /stopDistanceUnknown/)
    assert.match(home, /homeMeters/)
  })

  it("keeps Go farther than 40 meters and opens the map", () => {
    assert.match(home, /action === "go"/)
    assert.match(home, /openMaps\(destination\)/)
    assert.match(home, /data-go=""/)
  })

  it("replaces Go with Ich bin zu Hause inside 40 meters and opens the camera", () => {
    assert.match(home, /action === "photo"/)
    assert.match(home, /t\("atHome"\)/)
    assert.match(home, /takeMeterPhoto/)
    assert.doesNotMatch(home, /canMarkHome/)
    assert.doesNotMatch(home, /markHome/)
  })

  it("asks for the tacho and the close button after the photo", () => {
    assert.match(home, /action === "readings"/)
    assert.match(home, /meterEndLabel/)
    assert.match(home, /confirmShift/)
  })

  it("keeps watching the home distance after a reopen and when the page is offline", () => {
    assert.match(home, /watchPosition/)
    assert.match(home, /maximumAge: 1000/)
    assert.match(home, /visibilitychange/)
    assert.match(home, /homeArrived\(/)
    assert.doesNotMatch(home, /setArrived\(true\)/)
  })
})
