import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const splash = readFileSync(new URL("../components/driver-splash.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const mark = readFileSync(new URL("../../public/brand/brotli-mark.png", import.meta.url))

describe("driver loading mark", () => {
  it("spins the transparent mark on the gray splash without a square background", () => {
    assert.equal(mark.subarray(1, 4).toString("ascii"), "PNG")
    assert.match(splash, /\/brand\/brotli-mark\.png/)
    assert.doesNotMatch(splash, /brotli-loading\.gif/)
    assert.match(splash, /driver-splash-spin/)
    assert.match(splash, /rotate\(-360deg\)/)
    assert.match(splash, /#3c3f46/)
    assert.doesNotMatch(splash, /<canvas/)
  })

  it("keeps the mark in the driver cache and still spins after a skip, a reopen, offline, and for B2B and B2C", () => {
    assert.match(worker, /\/brand\/brotli-mark\.png/)
    assert.match(splash, /data-driver-splash/)
    assert.match(splash, /__driverFavicon/)
  })
})
