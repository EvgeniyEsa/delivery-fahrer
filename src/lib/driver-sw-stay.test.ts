import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const sync = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const page = readFileSync(new URL("../app/driver/page.tsx", import.meta.url), "utf8")
const layout = readFileSync(new URL("../app/driver/layout.tsx", import.meta.url), "utf8")
const shell = readFileSync(new URL("../components/driver-shell.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")

describe("driver page stays open after a cache change", () => {
  it("lets the new service worker take over without navigating the open driver page", () => {
    assert.match(worker, /driver-tour/)
    assert.match(worker, /skipWaiting/)
    assert.match(worker, /clients\.claim/)
    assert.doesNotMatch(worker, /page\.navigate/)
    assert.doesNotMatch(worker, /caches\.delete/)
    assert.doesNotMatch(legacyWorker, /caches\.delete/)
    assert.doesNotMatch(worker, /clients\.matchAll/)
    assert.doesNotMatch(legacyWorker, /page\.navigate/)
    assert.doesNotMatch(page, /fallback=\{<DriverShell/)
    assert.doesNotMatch(page, /location\.reload/)
    assert.doesNotMatch(layout, /location\.reload/)
  })

  it("refreshes tour data on the open page instead of reloading after the controller changes", () => {
    assert.match(keep, /controllerchange/)
    assert.match(keep, /router\.refresh/)
    assert.doesNotMatch(keep, /location\.reload/)
    assert.doesNotMatch(sync, /location\.reload/)
    assert.doesNotMatch(sync, /driver-sw-reload/)
    assert.doesNotMatch(sync, /controllerchange/)
    assert.match(sync, /register\("\/driver-sw\.js", \{ scope: "\/driver" \}\)/)
    assert.match(shell, /Загрузка тура/)
  })

  it("keeps the open tour after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /TourSync/)
    assert.match(list, /DriverStopMap/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(sync, /offline/)
    assert.match(stopMap, /DriverFaviconSpin/)
    assert.doesNotMatch(list, /b2b.*location\.reload|location\.reload.*b2b/i)
    assert.doesNotMatch(worker, /page\.navigate/)
    assert.match(keep, /navigator\.onLine === false/)
  })

  it("loads the stay-open worker with the new driver cache", () => {
    assert.match(keep, /driver-tour/)
    assert.match(worker, /driver-tour/)
    assert.match(legacyWorker, /driver-tour/)
    assert.doesNotMatch(worker, /driver-tour-v53/)
  })
})
