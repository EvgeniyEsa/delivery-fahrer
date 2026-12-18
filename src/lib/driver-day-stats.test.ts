import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { driverDayStats, filterDriverStats, formatDriverHours } from "./driver-day-stats.ts"

const root = new URL("../../", import.meta.url)

function read(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

const empty = { days: {}, starts: {}, times: {}, plans: {} }

describe("driver day stats", () => {
  it("uses the closed day for hours, kilometers, and deliveries", () => {
    const stats = driverDayStats({
      ...empty,
      days: { "2026-12-03": { minutes: 43, km: 96, deliveries: 28 } },
      times: { "sub:kehren:2026-12-03": "2026-12-03T08:00:00.000Z" },
    })
    assert.equal(stats.days[0]?.minutes, 43)
    assert.equal(stats.days[0]?.km, 96)
    assert.equal(stats.days[0]?.deliveries, 28)
  })

  it("leaves kilometers empty when the day has no recorded distance", () => {
    const stats = driverDayStats({
      ...empty,
      starts: { "2026-12-10": { at: "2026-12-10T07:00:00.000Z", until: "2026-12-10T09:19:00.000Z" } },
    })
    assert.equal(stats.days[0]?.km, null)
    assert.equal(stats.total.km, null)
  })

  it("counts hours from the shift when the day is not closed", () => {
    const stats = driverDayStats({
      ...empty,
      starts: { "2026-12-10": { at: "2026-12-10T07:00:00.000Z", until: "2026-12-10T09:19:00.000Z" } },
    })
    assert.equal(stats.days[0]?.minutes, 139)
    assert.equal(formatDriverHours(139), "2 ч 19 мин")
  })

  it("counts hours from the first and last delivery mark when there is no shift", () => {
    const stats = driverDayStats({
      ...empty,
      times: {
        "sub:a:2026-12-11": "2026-12-11T08:00:00.000Z",
        "sub:b:2026-12-11": "2026-12-11T10:22:00.000Z",
      },
    })
    assert.equal(stats.days[0]?.minutes, 142)
  })

  it("keeps a skipped planned stop in stops and clients, and counts only confirmed deliveries", () => {
    const stats = driverDayStats({
      ...empty,
      starts: { "2026-12-18": { at: "2026-12-18T07:00:00.000Z" } },
      times: { "sub:kehren:2026-12-18": "2026-12-18T08:10:00.000Z" },
      plans: { "2026-12-18": { stopIds: ["pick:moss:2026-12-18", "sub:kehren:2026-12-18", "sub:caritas:2026-12-18"] } },
    })
    assert.equal(stats.days[0]?.deliveries, 1)
    assert.equal(stats.days[0]?.stops, 2)
    assert.equal(stats.days[0]?.clients, 2)
  })

  it("counts a reopened stop once", () => {
    const stats = driverDayStats({
      ...empty,
      times: { "sub:kehren:2026-12-14": "2026-12-14T08:00:00.000Z" },
      plans: { "2026-12-14": { stopIds: ["sub:kehren:2026-12-14"] } },
    })
    assert.equal(stats.days[0]?.stops, 1)
    assert.equal(stats.days[0]?.clients, 1)
    assert.equal(stats.days[0]?.deliveries, 1)
  })

  it("does not count a bakery pickup or the driver home stop as a client", () => {
    const stats = driverDayStats({
      ...empty,
      times: {
        "pick:moss:2026-12-15": "2026-12-15T06:30:00.000Z",
        "self:home:2026-12-15": "2026-12-15T12:00:00.000Z",
        "sub:b2b:2026-12-15": "2026-12-15T08:00:00.000Z",
        "sub:b2c:2026-12-15": "2026-12-15T09:00:00.000Z",
      },
    })
    assert.equal(stats.days[0]?.stops, 2)
    assert.equal(stats.days[0]?.clients, 2)
  })

  it("places a shop order without a date in the id on the Berlin day of the mark", () => {
    const stats = driverDayStats({
      ...empty,
      times: { "order-1042": "2026-12-15T23:30:00.000Z" },
    })
    assert.equal(stats.days[0]?.day, "2026-12-16")
    assert.equal(stats.days[0]?.clients, 1)
  })

  it("sums clients across working days for the total row", () => {
    const stats = driverDayStats({
      ...empty,
      times: {
        "sub:kehren:2026-12-16": "2026-12-16T08:00:00.000Z",
        "sub:caritas:2026-12-16": "2026-12-16T09:00:00.000Z",
        "sub:kehren:2026-12-17": "2026-12-17T08:00:00.000Z",
      },
    })
    assert.equal(stats.total.clients, 3)
    assert.equal(stats.days.length, 2)
  })

  it("keeps a started day with no deliveries", () => {
    const stats = driverDayStats({
      ...empty,
      starts: { "2026-12-09": { at: "2026-12-09T07:00:00.000Z", until: "2026-12-09T07:00:00.000Z" } },
    })
    assert.equal(stats.days[0]?.day, "2026-12-09")
    assert.equal(stats.days[0]?.deliveries, 0)
  })

  it("ignores a future route that has no marks, shift, or closed day", () => {
    const stats = driverDayStats({
      ...empty,
      plans: { "2026-12-21": { stopIds: ["sub:caritas:2026-12-21"] } },
    })
    assert.equal(stats.days.length, 0)
    assert.equal(stats.total.clients, 0)
  })

  it("returns an empty table when there is no driver data", () => {
    const stats = driverDayStats(empty)
    assert.deepEqual(stats.days, [])
    assert.equal(stats.total.minutes, null)
    assert.equal(formatDriverHours(null), "—")
  })

  it("filters by month and day and recounts the total", () => {
    const stats = driverDayStats({
      ...empty,
      times: {
        "sub:a:2026-11-18": "2026-11-18T08:00:00.000Z",
        "sub:b:2026-12-03": "2026-12-03T08:00:00.000Z",
        "sub:c:2026-12-18": "2026-12-18T08:00:00.000Z",
      },
    })
    const december = filterDriverStats(stats, { month: "12" })
    assert.deepEqual(december.days.map((row) => row.day), ["2026-12-03", "2026-12-18"])
    assert.equal(december.total.clients, 2)
    const oneDay = filterDriverStats(stats, { month: "12", day: "18" })
    assert.deepEqual(oneDay.days.map((row) => row.day), ["2026-12-18"])
    assert.equal(oneDay.total.clients, 1)
  })

  it("keeps every day when the month or day is not a real choice", () => {
    const stats = driverDayStats({
      ...empty,
      times: { "sub:a:2026-12-03": "2026-12-03T08:00:00.000Z" },
    })
    assert.equal(filterDriverStats(stats, { month: "13", day: "0" }).days.length, 1)
    assert.equal(filterDriverStats(stats, {}).days.length, 1)
  })

  it("puts the drivers section and the stats page in the dashboard", () => {
    const sidebar = read("src/components/app-sidebar.tsx")
    const statsPage = read("src/app/(dashboard)/drivers/[id]/stats/page.tsx")
    const section = read("src/app/(dashboard)/drivers/page.tsx")
    const payList = read("src/app/(dashboard)/drivers/pay/page.tsx")
    assert.match(sidebar, /Водители/)
    assert.match(sidebar, /href="\/drivers"/)
    assert.match(sidebar, /href="\/drivers\/pay"/)
    assert.match(sidebar, /Оплата/)
    assert.doesNotMatch(sidebar, /title: "Оплата"/)
    assert.match(sidebar, /SidebarMenuSub/)
    assert.match(statsPage, /summary-zebra/)
    assert.match(statsPage, /Все дни/)
    assert.match(statsPage, /name="month"/)
    assert.match(statsPage, /name="day"/)
    assert.doesNotMatch(statsPage, />Доставки</)
    assert.doesNotMatch(statsPage, />Остановки</)
    assert.match(statsPage, /readDriverPay/)
    assert.match(statsPage, /listDeliveryTimes/)
    assert.match(statsPage, /readRoutePlans/)
    assert.match(statsPage, /driver.current/)
    assert.match(section, /\/stats/)
    assert.match(section, /Экран/)
    assert.match(payList, /\/pay/)
  })
})
