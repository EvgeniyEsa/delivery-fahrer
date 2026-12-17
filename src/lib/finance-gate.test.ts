import assert from "node:assert/strict"
import { randomBytes, scryptSync } from "node:crypto"
import { describe, it } from "node:test"

import { financeReportPasswordOk, readFinanceGate, signFinanceGate } from "./finance-gate.ts"

const secret = "test-secret-that-is-at-least-32-chars"

function stored(password: string) {
  const salt = randomBytes(16).toString("base64url")
  const hash = scryptSync(password, salt, 32).toString("base64url")
  return { salt, hash }
}

describe("finance report password", () => {
  it("accepts only the matching password", () => {
    const record = stored("correct-horse")
    assert.equal(financeReportPasswordOk("correct-horse", record.salt, record.hash), true)
    assert.equal(financeReportPasswordOk("wrong-horse", record.salt, record.hash), false)
    assert.equal(financeReportPasswordOk("", record.salt, record.hash), false)
    assert.equal(financeReportPasswordOk("correct-horse", "", record.hash), false)
    assert.equal(financeReportPasswordOk("correct-horse", record.salt, ""), false)
    assert.equal(financeReportPasswordOk("correct-horse", record.salt, "%%%"), false)
  })

  it("opens a finance cookie and rejects a stale or foreign one", async () => {
    const now = Date.parse("2026-12-16T09:00:00Z")
    const token = await signFinanceGate(secret, now)
    assert.equal(await readFinanceGate(token ?? "", secret, now + 1000), true)
    assert.equal(await readFinanceGate(token ?? "", secret, now + 13 * 60 * 60 * 1000), false)
    assert.equal(await readFinanceGate(token ?? "", `${secret}-other-key-still-long-enough`, now + 1000), false)
    assert.equal(await readFinanceGate(undefined, secret, now), false)
    assert.equal(await signFinanceGate("short"), null)
  })
})
