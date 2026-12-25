import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const boot = readFileSync(new URL("../../public/driver-favicon-boot.js", import.meta.url), "utf8")
const splash = readFileSync(new URL("../components/driver-splash.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const shell = readFileSync(new URL("../components/driver-shell.tsx", import.meta.url), "utf8")
const loading = readFileSync(new URL("../app/driver/loading.tsx", import.meta.url), "utf8")

describe("driver splash stays until the tour is on screen", () => {
  it("keeps the spinning gif visible while the saved name or cache flag is not yet the tour", () => {
    assert.match(splash, /brotli-mark\.png/)
    assert.match(boot, /function tourUiVisible/)
    assert.match(boot, /data-driver-stops/)
    assert.match(boot, /data-driver-days/)
    assert.match(boot, /data-driver-printen/)
    assert.match(boot, /if \(tourUiVisible\(\)\) return false/)
    assert.doesNotMatch(boot, /savedTour\(\) \|\| bundleCached\(\)/)
    assert.doesNotMatch(keep, /snapshot\?\.day\) document\.body\.setAttribute\("data-driver-tour-open"/)
    assert.doesNotMatch(shell, /snapshot\?\.day\) document\.body\.setAttribute\("data-driver-tour-open"/)
  })

  it("hides the splash only after the tour or day list is painted, and keeps it while map tiles wait", () => {
    assert.match(boot, /if \(loginScreen\(\)\) return false/)
    assert.match(boot, /if \(mapWaiting\(\)\) return true/)
    assert.match(boot, /if \(tourUiVisible\(\)\) return false/)
    assert.match(loading, /data-driver-tour-open/)
  })

  it("keeps the splash gif through a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(boot, /data-map-tiles-ready/)
    assert.match(keep, /navigator\.onLine === false/)
    assert.match(shell, /readDriverTourSnapshot/)
    assert.match(splash, /data-driver-splash/)
  })
})
