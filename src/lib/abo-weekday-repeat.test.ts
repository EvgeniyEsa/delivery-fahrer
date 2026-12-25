import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { remainingWeekdayLabel, sameWeekdayOrderDays } from "./abo-weekday-repeat.ts"

const form = readFileSync(new URL("../components/b2b-order-form.tsx", import.meta.url), "utf8")
const actions = readFileSync(new URL("../app/abo/[token]/actions.ts", import.meta.url), "utf8")

describe("save flow weekday repeat", () => {
  it("copies a Monday order onto the remaining Mondays in the calendar", () => {
    const days = sameWeekdayOrderDays("2026-12-28", "2026-12-24", "2027-01-25")
    assert.deepEqual(days, ["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"])
    assert.equal(days.includes("2026-12-29"), false)
    assert.equal(days.includes("2027-01-03"), false)
  })

  it("works for any weekday, not only Monday, and keeps the chosen day", () => {
    assert.deepEqual(sameWeekdayOrderDays("2026-12-24", "2026-12-24", "2027-01-14"), [
      "2026-12-24",
      "2026-12-31",
      "2027-01-07",
      "2027-01-14",
    ])
    assert.deepEqual(sameWeekdayOrderDays("2026-12-27", "2026-12-24", "2027-01-10"), [
      "2026-12-27",
      "2027-01-03",
      "2027-01-10",
    ])
    assert.equal(remainingWeekdayLabel("2026-12-28"), "Alle weiteren Montage")
    assert.equal(remainingWeekdayLabel("2026-12-29"), "Alle weiteren Dienstage")
    assert.equal(remainingWeekdayLabel("2026-12-27"), "Alle weiteren Sonntage")
  })

  it("skips closed and paused days, keeps later same weekdays after a reopen, and ignores earlier Mondays", () => {
    const skip = new Set(["2027-01-04", "2027-01-18"])
    const days = sameWeekdayOrderDays("2026-12-28", "2026-12-24", "2027-01-25", (day) => skip.has(day))
    assert.deepEqual(days, ["2026-12-28", "2027-01-11", "2027-01-25"])
    assert.deepEqual(sameWeekdayOrderDays("2027-01-11", "2026-12-24", "2027-01-25"), [
      "2027-01-11",
      "2027-01-18",
      "2027-01-25",
    ])
    assert.equal(sameWeekdayOrderDays("2027-01-11", "2026-12-24", "2027-01-25").includes("2026-12-28"), false)
    assert.deepEqual(sameWeekdayOrderDays("2026-12-19", "2026-12-24", "2027-01-02"), [])
  })

  it("asks after save whether to keep only this day or copy to the remaining same weekdays", () => {
    assert.match(form, /Nur diesen Tag speichern/)
    assert.match(form, /remainingWeekdayLabel/)
    assert.match(form, /name="scope" value="weekday"/)
    assert.match(form, /name="scope" value="one"/)
    assert.match(actions, /scope.*weekday/)
    assert.match(actions, /sameWeekdayOrderDays/)
  })
})
