import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { FINANCE_IDLE_MS, financeIdleDue } from "./finance-idle.ts"

describe("finance report idle lock", () => {
  const start = Date.parse("2026-12-16T12:00:00Z")

  it("waits five minutes before locking", () => {
    assert.equal(FINANCE_IDLE_MS, 300_000)
    assert.equal(financeIdleDue(start, start + FINANCE_IDLE_MS - 1), false)
    assert.equal(financeIdleDue(start, start + FINANCE_IDLE_MS), true)
  })

  it("starts again after a mouse, key, or touch", () => {
    const moved = start + 4 * 60 * 1000
    assert.equal(financeIdleDue(moved, start + FINANCE_IDLE_MS), false)
    assert.equal(financeIdleDue(moved, moved + FINANCE_IDLE_MS), true)
  })
})
