import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  OFFICE_LOGIN_FAIL_LIMIT,
  OFFICE_LOGIN_LOCK_MS,
  OFFICE_LOGIN_WARN_TEXT,
  OFFICE_LOGIN_WARN_TITLE,
  emptyOfficeLoginGuard,
  officeClientKey,
  officeLoginLocked,
  officeLoginWarn,
  parseOfficeLoginGuard,
  recordOfficeLoginFailure,
  recordOfficeLoginSuccess,
} from "./office-login-guard.ts"

const NOW = Date.parse("2026-12-21T08:12:00.000Z")

describe("office login guard", () => {
  it("lets the first two wrong passwords through without the warning", () => {
    let book = emptyOfficeLoginGuard()
    book = recordOfficeLoginFailure(book, "203.0.113.8", NOW)
    assert.equal(officeLoginLocked(book, "203.0.113.8", NOW), false)
    assert.equal(officeLoginWarn(book, "203.0.113.8", NOW), false)
    book = recordOfficeLoginFailure(book, "203.0.113.8", NOW + 1000)
    assert.equal(officeLoginLocked(book, "203.0.113.8", NOW + 1000), false)
    assert.equal(officeLoginWarn(book, "203.0.113.8", NOW + 1000), false)
    assert.equal(book.clients["203.0.113.8"]?.fails, 2)
  })

  it("shows the warning and locks password login on the third failure", () => {
    let book = emptyOfficeLoginGuard()
    for (let step = 0; step < OFFICE_LOGIN_FAIL_LIMIT; step += 1) {
      book = recordOfficeLoginFailure(book, "203.0.113.8", NOW + step)
    }
    assert.equal(officeLoginLocked(book, "203.0.113.8", NOW + 3), true)
    assert.equal(officeLoginWarn(book, "203.0.113.8", NOW + 3), true)
    assert.match(OFFICE_LOGIN_WARN_TITLE, /заметили/i)
    assert.match(OFFICE_LOGIN_WARN_TEXT, /полици/i)
    assert.match(OFFICE_LOGIN_WARN_TEXT, /записан/i)
  })

  it("keeps the lock for fifteen minutes and then opens password login again", () => {
    let book = emptyOfficeLoginGuard()
    for (let step = 0; step < OFFICE_LOGIN_FAIL_LIMIT; step += 1) {
      book = recordOfficeLoginFailure(book, "203.0.113.8", NOW)
    }
    assert.equal(officeLoginLocked(book, "203.0.113.8", NOW + OFFICE_LOGIN_LOCK_MS - 1), true)
    assert.equal(officeLoginLocked(book, "203.0.113.8", NOW + OFFICE_LOGIN_LOCK_MS), false)
    assert.equal(officeLoginWarn(book, "203.0.113.8", NOW + OFFICE_LOGIN_LOCK_MS), false)
  })

  it("does not lock a different address after three failures from one place", () => {
    let book = emptyOfficeLoginGuard()
    for (let step = 0; step < OFFICE_LOGIN_FAIL_LIMIT; step += 1) {
      book = recordOfficeLoginFailure(book, "203.0.113.8", NOW)
    }
    assert.equal(officeLoginLocked(book, "198.51.100.4", NOW), false)
    assert.equal(officeLoginWarn(book, "198.51.100.4", NOW), false)
  })

  it("clears the count after a successful office login", () => {
    let book = emptyOfficeLoginGuard()
    book = recordOfficeLoginFailure(book, "203.0.113.8", NOW)
    book = recordOfficeLoginFailure(book, "203.0.113.8", NOW + 1)
    book = recordOfficeLoginSuccess(book, "203.0.113.8")
    assert.equal(book.clients["203.0.113.8"], undefined)
    book = recordOfficeLoginFailure(book, "203.0.113.8", NOW + 2)
    assert.equal(officeLoginWarn(book, "203.0.113.8", NOW + 2), false)
  })

  it("reads the first forwarded address and falls back when the header is empty", () => {
    assert.equal(officeClientKey("203.0.113.8, 10.0.0.1", "198.51.100.4"), "203.0.113.8")
    assert.equal(officeClientKey("  ", "198.51.100.4"), "198.51.100.4")
    assert.equal(officeClientKey(null, null), "unknown")
  })

  it("starts from an empty book when the stored file is missing or broken", () => {
    assert.deepEqual(parseOfficeLoginGuard(null), emptyOfficeLoginGuard())
    assert.deepEqual(parseOfficeLoginGuard("{"), emptyOfficeLoginGuard())
    assert.deepEqual(parseOfficeLoginGuard({ clients: { bad: { fails: "x" } } }), emptyOfficeLoginGuard())
  })

  it("wires the warning into the office login form and leaves fingerprint open", () => {
    const form = readFileSync(new URL("../components/office-login-form.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/office/actions.ts", import.meta.url), "utf8")
    assert.match(form, /OFFICE_LOGIN_WARN_TITLE/)
    assert.match(form, /OFFICE_LOGIN_WARN_TEXT/)
    assert.match(form, /role="alertdialog"/)
    assert.match(actions, /officeLoginLocked/)
    assert.match(actions, /recordOfficeLoginFailure/)
    assert.match(actions, /recordOfficeLoginSuccess/)
    const fingerprint = actions.slice(actions.indexOf("export async function beginOfficeFingerprintLogin"))
    assert.equal(fingerprint.includes("officeLoginLocked"), false)
  })
})
