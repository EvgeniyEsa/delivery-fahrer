import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { readFinanceGate, signFinanceGate } from "./finance-gate.ts"
import { financeLockOffersFingerprint, financeUnlockFromFingerprint } from "./finance-fingerprint.ts"
import { FINANCE_IDLE_MS } from "./finance-idle.ts"

const secret = "test-secret-that-is-at-least-32-chars"

describe("finance report fingerprint", () => {
  it("offers the fingerprint next to the password", () => {
    assert.equal(financeLockOffersFingerprint(), true)
  })

  it("opens the finance report only after the fingerprint is verified", async () => {
    const now = Date.parse("2026-12-16T12:00:00Z")
    assert.equal(financeUnlockFromFingerprint(false), false)
    assert.equal(financeUnlockFromFingerprint(true), true)
    const token = financeUnlockFromFingerprint(true) ? await signFinanceGate(secret, now) : null
    assert.equal(await readFinanceGate(token ?? "", secret, now + 1000), true)
    assert.equal(await readFinanceGate(undefined, secret, now), false)
  })

  it("leaves the five-minute idle lock in place", () => {
    assert.equal(FINANCE_IDLE_MS, 5 * 60 * 1000)
  })
})
