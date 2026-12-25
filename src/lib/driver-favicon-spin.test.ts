import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  DRIVER_FAVICON_REST,
  DRIVER_FAVICON_TICK_MS,
  driverFaviconBusy,
  faviconSpinFrames,
  nextFaviconAngle,
} from "./driver-favicon-spin.ts"

const spin = readFileSync(new URL("./driver-favicon-spin.ts", import.meta.url), "utf8")
const boot = readFileSync(new URL("../../public/driver-favicon-boot.js", import.meta.url), "utf8")
const root = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8")
const layout = readFileSync(new URL("../app/driver/layout.tsx", import.meta.url), "utf8")
const splash = readFileSync(new URL("../components/driver-splash.tsx", import.meta.url), "utf8")
const shell = readFileSync(new URL("../components/driver-shell.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("driver favicon loading spin", () => {
  it("keeps spinning only the inner circle counterclockwise while loading", () => {
    assert.equal(nextFaviconAngle(0), 342)
    assert.equal(nextFaviconAngle(342), 324)
    assert.equal(nextFaviconAngle(10, 18), 352)
    assert.deepEqual(faviconSpinFrames(4), [0, 342, 324, 306, 288])
    assert.deepEqual(faviconSpinFrames(20).at(-1), 0)
    assert.equal(new Set(faviconSpinFrames(19)).size, 20)
    assert.equal(DRIVER_FAVICON_TICK_MS, 90)
    assert.match(spin, /return \(turn - delta \+ 360\) % 360/)
    assert.doesNotMatch(spin, /turn \+ delta/)
    assert.match(spin, /window\.setInterval\(tick, DRIVER_FAVICON_TICK_MS\)/)
    assert.match(spin, /function tick\(\) \{\n  angle = nextFaviconAngle\(angle\)\n  paint\(angle\)\n\}/)
    assert.match(spin, /window\.clearInterval\(timer\)/)
    assert.doesNotMatch(spin, /setTimeout\(tick/)
    assert.match(spin, /ctx\.rotate\(\(turn \* Math\.PI\) \/ 180\)/)
    assert.match(spin, /drawDrop\(ctx, size\)/)
    assert.match(spin, /drawInner\(ctx, size, turn\)/)
    assert.doesNotMatch(spin, /drawDrop\(ctx, size, turn\)/)
    const dropFn = spin.slice(spin.indexOf("function drawDrop"), spin.indexOf("function drawHalo"))
    assert.doesNotMatch(dropFn, /rotate/)
  })

  it("keeps the resting pin with the soft graphite halo and white outline", () => {
    assert.match(spin, /#3a3d42/)
    assert.match(spin, /createRadialGradient/)
    assert.match(spin, /strokeStyle = "#ffffff"/)
    assert.match(spin, /#f97316/)
    assert.equal(DRIVER_FAVICON_REST, "/driver/mark-192.png?v=45")
    assert.match(spin, /canvas\.toDataURL/)
    assert.match(spin, /link\[rel='icon'\]/)
  })

  it("spins while the tour shell is loading and stops when the hold ends", () => {
    assert.equal(driverFaviconBusy(1), true)
    assert.equal(driverFaviconBusy(0), false)
    assert.equal(driverFaviconBusy(Number.NaN), false)
    assert.match(shell, /DriverFaviconSpin/)
    assert.match(shell, /Загрузка тура/)
    assert.match(shell, /data-driver-shell/)
    assert.match(spin, /holdDriverFavicon/)
    assert.match(spin, /restoreIcons/)
    assert.match(spin, /paint\(0\)/)
    assert.match(spin, /if \(!driverFaviconBusy\(holds\)\) stopSpin\(\)/)
    assert.match(spin, /timer = window\.setInterval\(tick, DRIVER_FAVICON_TICK_MS\)/)
  })

  it("keeps spinning while the stop map is still black and tiles are missing", () => {
    assert.match(stopMap, /DriverFaviconSpin/)
    assert.match(stopMap, /tilesReady/)
    assert.match(stopMap, /onTilesReady/)
    assert.match(routeMap, /eventHandlers=\{onTilesReady \? \{ load: onTilesReady \}/)
    assert.match(routeMap, /driverMarkAnchor/)
    assert.match(routeMap, /radial-gradient\(/)
  })

  it("keeps the favicon spin after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /DriverStopMap/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.match(stopMap, /DriverFaviconSpin/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
  })

  it("loads the spinning favicon with the new driver cache", () => {
    assert.match(keep, /driver-tour/)
    assert.match(worker, /driver-tour/)
    assert.match(legacyWorker, /driver-tour/)
    assert.doesNotMatch(worker, /driver-tour-v53/)
  })

  it("starts the inner circle before React and keeps it spinning until caches are ready", () => {
    assert.match(layout, /driver-favicon-boot\.js/)
    assert.match(layout, /dangerouslySetInnerHTML/)
    assert.match(layout, /DriverSplash/)
    assert.match(root, /driver-favicon-boot\.js/)
    assert.match(root, /beforeInteractive/)
    assert.match(boot, /window\.__driverFavicon/)
    assert.match(boot, /start\(\)/)
    assert.match(boot, /value - STEP \+ 360/)
    assert.match(boot, /setInterval\(tick, TICK_MS\)/)
    assert.match(boot, /data-driver-caches/)
    assert.match(boot, /data-map-tiles-ready/)
    assert.match(boot, /driver-splash-mark/)
    assert.match(boot, /if \(window\.__driverFavicon\) return/)
    assert.doesNotMatch(boot, /value \+ STEP/)
    assert.match(splash, /brotli-mark\.png/)
    assert.match(splash, /__driverFavicon/)
    assert.match(keep, /data-driver-caches/)
    assert.match(keep, /keepDriverOnPhone/)
    assert.match(keep, /data-driver-bundle/)
    assert.match(keep, /keepDriverOnPhone/)
    assert.doesNotMatch(keep, /setTimeout\(release, 1200\)/)
    assert.match(stopMap, /data-map-tiles-ready/)
    assert.match(spin, /__driverFavicon/)
    assert.match(worker, /driver-favicon-boot\.js/)
  })
})
