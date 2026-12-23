import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { driverCrashHome, driverCrashReload } from "./driver-crash-home.ts"

const globalError = readFileSync(new URL("../app/global-error.tsx", import.meta.url), "utf8")
const driverError = readFileSync(new URL("../app/driver/error.tsx", import.meta.url), "utf8")
const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8")
const officeLogin = readFileSync(new URL("../app/office/login/page.tsx", import.meta.url), "utf8")
const nextDefault = readFileSync(new URL("../../node_modules/next/dist/client/components/builtin/global-error.js", import.meta.url), "utf8")

describe("driver crash screen", () => {
  it("keeps a crashed driver page on the driver route", () => {
    assert.equal(driverCrashHome("/driver"), true)
    assert.equal(driverCrashHome("/driver/login"), true)
    assert.equal(driverCrashHome("/driver?day=2026-12-22"), true)
    assert.equal(driverCrashHome("/office/login"), false)
    assert.equal(driverCrashHome("/"), false)
    assert.equal(driverCrashReload("/driver"), "/driver")
    assert.equal(driverCrashReload("/office/login"), "/office/login")
  })

  it("replaces the Next Back button that opens the office login", () => {
    assert.match(nextDefault, /children: "Back"/)
    assert.match(nextDefault, /window.history.back/)
    assert.match(nextDefault, /window.location.href = '\/'/)
    assert.match(globalError, /driverCrashHome/)
    assert.match(globalError, /location\.assign\("\/driver"\)/)
    assert.doesNotMatch(globalError, /history\.back/)
    assert.doesNotMatch(globalError, />Back</)
    assert.doesNotMatch(globalError, /office\/login/)
    assert.match(driverError, /location\.assign\("\/driver"\)/)
    assert.doesNotMatch(driverError, /history\.back/)
    assert.doesNotMatch(driverError, />Back</)
    assert.doesNotMatch(driverError, /office\/login/)
  })

  it("does not send a driver-only phone from the site root into the office login", () => {
    assert.match(home, /verifyDriverSession/)
    assert.match(home, /hasOfficeSession/)
    assert.match(home, /redirect\("\/driver"\)/)
    assert.match(home, /redirect\("\/office\/login"\)/)
    assert.doesNotMatch(officeLogin, /redirect\("\/driver"\)/)
  })

  it("still recovers after a skip, a reopen, bakery morning, offline, and B2B or B2C stops", () => {
    assert.match(driverError, /Открыть маршрут/)
    assert.match(globalError, /Открыть маршрут/)
    assert.match(driverError, /retry/)
    assert.match(globalError, /retry/)
  })
})
