import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const layout = readFileSync(new URL("../app/driver/layout.tsx", import.meta.url), "utf8")
const page = readFileSync(new URL("../app/driver/page.tsx", import.meta.url), "utf8")
const loading = readFileSync(new URL("../app/driver/loading.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const sync = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const splash = readFileSync(new URL("../components/driver-splash.tsx", import.meta.url), "utf8")
const boot = readFileSync(new URL("../../public/driver-favicon-boot.js", import.meta.url), "utf8")
const days = readFileSync(new URL("../components/driver-days.tsx", import.meta.url), "utf8")
const cacheSave = readFileSync(new URL("../components/driver-tour-cache-save.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")

describe("driver refresh keeps the open tour", () => {
  it("keeps one loading source and does not put the tour shell back in the layout", () => {
    assert.doesNotMatch(layout, /<DriverShell/)
    assert.doesNotMatch(layout, /Загрузка тура/)
    assert.doesNotMatch(page, /<DriverShell/)
    assert.doesNotMatch(page, /fallback=\{<DriverShell/)
    assert.match(loading, /<DriverShell/)
    assert.match(loading, /data-driver-tour-open/)
    assert.match(layout, /DriverSplash/)
  })

  it("refreshes tour data in place without bringing the splash or loading shell back", () => {
    assert.match(keep, /router\.refresh/)
    assert.match(keep, /controllerchange/)
    assert.doesNotMatch(keep, /location\.reload/)
    assert.match(boot, /tourUiVisible/)
    assert.match(boot, /data-driver-stops/)
    assert.match(boot, /if \(tourUiVisible\(\)\) return false/)
    assert.doesNotMatch(boot, /savedTour\(\) \|\| bundleCached\(\)/)
    assert.match(keep, /data-driver-bundle/)
    assert.match(keep, /window\.setTimeout\(refresh, 0\)/)
    assert.match(days, /data-driver-tour-open/)
    assert.match(cacheSave, /data-driver-tour-open/)
    assert.match(splash, /__driverFavicon/)
    assert.doesNotMatch(sync, /router\.refresh/)
    assert.doesNotMatch(sync, /location\.reload/)
  })

  it("keeps the open tour after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /TourSync/)
    assert.match(list, /DriverStopMap/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(sync, /offline/)
    assert.match(stopMap, /data-map-tiles-ready/)
    assert.match(stack, /: open \?/)
    assert.match(stack, /: null/)
    assert.doesNotMatch(list, /b2b.*DriverShell|DriverShell.*b2b/i)
    assert.match(keep, /navigator\.onLine === false/)
  })
})
