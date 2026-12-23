import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const release = readFileSync(new URL("../components/release-site-worker.tsx", import.meta.url), "utf8")
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8")
const globalError = readFileSync(new URL("../app/global-error.tsx", import.meta.url), "utf8")
const driverError = readFileSync(new URL("../app/driver/error.tsx", import.meta.url), "utf8")

describe("driver crash stays out of the office login", () => {
  it("lets the site root read the driver cookie only inside Suspense", () => {
    assert.match(home, /<Suspense/)
    assert.match(home, /connection\(\)/)
    assert.match(home, /verifyDriverSession/)
    assert.match(home, /redirect\("\/driver"\)/)
    assert.match(home, /redirect\("\/office\/login"\)/)
  })

  it("keeps the driver service worker on driver pages only", () => {
    assert.match(keep, /register\("\/driver-sw\.js", \{ scope: "\/driver" \}\)/)
    assert.match(tour, /register\("\/driver-sw\.js", \{ scope: "\/driver" \}\)/)
    assert.match(keep, /scope === "\/"/)
    assert.match(release, /pathname !== "\/"/)
    assert.match(release, /registration\.unregister\(\)/)
    assert.match(layout, /<ReleaseSiteWorker \/>/)
    assert.doesNotMatch(release, /endsWith\("\/driver-sw\.js"\)\) continue/)
  })

  it("does not offer Back from a driver crash into the office login", () => {
    assert.doesNotMatch(globalError, /history\.back/)
    assert.doesNotMatch(globalError, />Back</)
    assert.doesNotMatch(driverError, /history\.back/)
    assert.match(globalError, /location\.assign\("\/driver"\)/)
    assert.match(driverError, /location\.assign\("\/driver"\)/)
  })
})
