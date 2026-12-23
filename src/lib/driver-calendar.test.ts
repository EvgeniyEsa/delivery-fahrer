import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  driverCalendarBounds,
  driverCalendarMark,
  driverMonthCells,
  driverBonusesOpen,
  driverDayFollowsRequest,
  mergeDriverDays,
  missedConfirmedDays,
  sameDayList,
  shiftDriverMonth,
} from "./driver-calendar.ts"

const today = "2026-12-16"

describe("driver month calendar", () => {
  it("shows every day of December", () => {
    const days = driverMonthCells("2026-12").filter((day): day is string => Boolean(day))
    assert.equal(days[0], "2026-12-01")
    assert.equal(days.at(-1), "2026-12-31")
    assert.equal(days.length, 31)
  })

  it("starts the month on Monday, with December 2026 offset by one", () => {
    const cells = driverMonthCells("2026-12")
    assert.equal(cells[0], null)
    assert.equal(cells[1], "2026-12-01")
  })

  it("reaches a full year ahead and a full year back", () => {
    const bounds = driverCalendarBounds(today)
    assert.equal(bounds.min, "2025-12-16")
    assert.equal(bounds.max, "2027-12-16")
    assert.equal(bounds.minMonth, "2025-12")
    assert.equal(bounds.maxMonth, "2027-12")
    assert.equal(shiftDriverMonth("2026-12", 12), "2027-12")
    assert.equal(shiftDriverMonth("2026-12", -12), "2025-12")
  })

  it("clamps a leap day when the target month is shorter", () => {
    assert.equal(driverCalendarBounds("2024-02-29").max, "2025-02-28")
  })

  it("marks past chosen days as worked and upcoming chosen days as selected", () => {
    const dates = ["2026-12-01", "2026-12-16", "2026-12-20"]
    assert.equal(driverCalendarMark("2026-12-01", today, dates), "worked")
    assert.equal(driverCalendarMark("2026-12-16", today, dates), "selected")
    assert.equal(driverCalendarMark("2026-12-20", today, dates), "selected")
    assert.equal(driverCalendarMark("2026-12-02", today, dates), "open")
    assert.equal(driverCalendarMark("2026-12-21", today, dates), "open")
  })

  it("keeps worked days and records only upcoming days inside the year", () => {
    const existing = ["2026-11-02", "2026-12-10", "2026-12-18"]
    const submitted = ["2026-12-01", "2026-12-18", "2027-06-01", "2028-01-01", "not-a-day"]
    assert.deepEqual(mergeDriverDays(existing, submitted, today, "2027-12-16"), [
      "2026-11-02",
      "2026-12-10",
      "2026-12-18",
      "2027-06-01",
    ])
  })

  it("stays on the day an arrow asked for", () => {
    assert.equal(driverDayFollowsRequest("2026-12-17", false), true)
    assert.equal(driverDayFollowsRequest(undefined, true), true)
    assert.equal(driverDayFollowsRequest(undefined, false), false)
  })

  it("keeps bonuses until the driver confirms the days", () => {
    const open = { chosen: true, dates: ["2026-12-18"], committedOn: null }
    assert.equal(driverBonusesOpen(open, [], "2026-12-20"), true)
  })

  it("drops bonuses when a confirmed day passed without a start", () => {
    const days = { chosen: true, dates: ["2026-12-18", "2026-12-20"], committedOn: "2026-12-17" }
    assert.deepEqual(missedConfirmedDays(days.dates, ["2026-12-20"], "2026-12-21", days.committedOn), [
      "2026-12-18",
    ])
    assert.equal(driverBonusesOpen(days, ["2026-12-20"], "2026-12-21"), false)
  })

  it("keeps bonuses when every confirmed day before today was worked", () => {
    const days = { chosen: true, dates: ["2026-12-18", "2026-12-20"], committedOn: "2026-12-17" }
    assert.deepEqual(missedConfirmedDays(days.dates, ["2026-12-18"], "2026-12-20", days.committedOn), [])
    assert.equal(driverBonusesOpen(days, ["2026-12-18"], "2026-12-20"), true)
  })

  it("does not treat today as a missed day and ignores days before the confirmation", () => {
    const days = { chosen: true, dates: ["2026-12-10", "2026-12-18"], committedOn: "2026-12-17" }
    assert.deepEqual(missedConfirmedDays(days.dates, [], "2026-12-18", days.committedOn), [])
    assert.equal(sameDayList(["2026-12-20", "2026-12-18"], ["2026-12-18", "2026-12-20"]), true)
    assert.equal(sameDayList(["2026-12-18"], ["2026-12-18", "2026-12-20"]), false)
  })

  it("drops an upcoming day the driver turns off and ignores a new past day", () => {
    assert.deepEqual(mergeDriverDays(["2026-12-01", "2026-12-20"], ["2026-11-30"], today, "2027-12-16"), [
      "2026-12-01",
    ])
  })

  it("keeps the Arbeitstage calendar collapsed until the driver opens it", () => {
    const calendar = readFileSync(new URL("../components/driver-days.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/driver/page.tsx", import.meta.url), "utf8")
    assert.match(page, /<DriverDays/)
    assert.match(calendar, /useState\(false\)/)
    assert.match(calendar, /data-driver-days-toggle/)
    assert.match(calendar, /aria-expanded=\{open\}/)
    assert.match(calendar, /open \?/)
    const panelAt = calendar.indexOf("data-driver-days-panel")
    const gridAt = calendar.indexOf("driverMonthCells(month)")
    const confirmAt = calendar.indexOf("onClick={confirmDays}")
    assert.equal(panelAt > 0, true)
    assert.equal(gridAt > panelAt, true)
    assert.equal(confirmAt > panelAt, true)
    assert.match(calendar, /function toggle\(day: string\)/)
    assert.match(calendar, /saveDriverDays\(picked\)/)
    assert.match(calendar, /day < today \|\| day > bounds\.max/)
  })

  it("still saves only upcoming days after the calendar is collapsed by default", () => {
    assert.deepEqual(mergeDriverDays(["2026-12-10"], ["2026-12-20", "2026-12-21"], today, "2027-12-16"), [
      "2026-12-10",
      "2026-12-20",
      "2026-12-21",
    ])
    assert.equal(driverCalendarMark("2026-12-20", today, ["2026-12-20"]), "selected")
    assert.equal(driverWorksStayOpen(), true)
  })
})

function driverWorksStayOpen() {
  const days = readFileSync(new URL("./driver-days.ts", import.meta.url), "utf8")
  return days.includes("if (!days.chosen) return true") && days.includes("days.dates.includes(day)")
}
