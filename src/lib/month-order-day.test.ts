import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { extendMonthOrderPeriod, mergeMonthOrderDays, monthOrderDayOpen } from "./month-order-day.ts"

describe("month order day", () => {
  it("lets a delivery on 24 December be added when the summary still ends on 19 December", () => {
    assert.equal(monthOrderDayOpen("2026-12-24"), true)
    assert.deepEqual(extendMonthOrderPeriod("2026-08-01", "2026-12-19", "2026-12-24"), {
      from: "2026-08-01",
      to: "2026-12-24",
    })
  })

  it("keeps the current period when the new date is already inside it", () => {
    assert.deepEqual(extendMonthOrderPeriod("2026-08-01", "2026-12-19", "2026-12-12"), {
      from: "2026-08-01",
      to: "2026-12-19",
    })
  })

  it("moves the start back when the added date is earlier than the period", () => {
    assert.deepEqual(extendMonthOrderPeriod("2026-08-01", "2026-12-19", "2026-07-30"), {
      from: "2026-07-30",
      to: "2026-12-19",
    })
  })

  it("rejects a broken date and keeps the old period", () => {
    assert.equal(monthOrderDayOpen("24.12.2026"), false)
    assert.equal(monthOrderDayOpen(""), false)
    assert.deepEqual(extendMonthOrderPeriod("2026-08-01", "2026-12-19", "завтра"), {
      from: "2026-08-01",
      to: "2026-12-19",
    })
  })

  it("keeps a newly added day after the summary reloads the longer period", () => {
    const merged = mergeMonthOrderDays(
      [{ subscriberId: "a", day: "2026-12-19", address: "Aachen", quantities: { brot: 2 } }],
      [
        { subscriberId: "a", day: "2026-12-19", address: "Aachen", quantities: { brot: 4 } },
        { subscriberId: "a", day: "2026-12-24", address: "Aachen", quantities: {} },
      ],
    )
    assert.deepEqual(
      merged.map((day) => [day.day, day.quantities.brot ?? 0]),
      [
        ["2026-12-19", 4],
        ["2026-12-24", 0],
      ],
    )
  })

  it("opens the date field past the current summary end", () => {
    const table = readFileSync(new URL("../components/month-order-table.tsx", import.meta.url), "utf8")
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    assert.equal(table.includes("max={to}"), false)
    assert.equal(table.includes("Дата вне выбранного периода."), false)
    assert.match(table, /extendMonthOrderPeriod/)
    assert.match(table, /onPeriodChange/)
    assert.match(board, /onPeriodChange/)
  })
})
