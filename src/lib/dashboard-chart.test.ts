import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { dashboardMonthDays, dashboardOrderChart } from "./dashboard-chart.ts"

const root = new URL("../", import.meta.url)

describe("dashboard chart", () => {
  it("counts this month by delivery day and leaves cancelled orders out", () => {
    const chart = dashboardOrderChart(
      [
        { id: "1", deliveryDate: "2026-12-02", status: "pending" },
        { id: "2", deliveryDate: "2026-12-02", status: "delivered" },
        { id: "3", shopifyOrderId: "s3", deliveryDate: "2026-12-03", status: "in_transit" },
        { id: "4", deliveryDate: "2026-11-30", status: "pending" },
        { id: "5", deliveryDate: null, status: "pending" },
        { id: "6", deliveryDate: "2026-12-04", status: "pending" },
      ],
      "2026-12-25",
      ["6"],
      ["s3"],
    )
    assert.equal(dashboardMonthDays("2026-12-25").length, 31)
    assert.equal(chart.days[1]?.count, 2)
    assert.equal(chart.days[1]?.pending, 1)
    assert.equal(chart.days[1]?.delivered, 1)
    assert.equal(chart.days[2]?.count, 0)
    assert.equal(chart.days[3]?.count, 0)
    assert.equal(chart.total, 2)
    assert.equal(chart.max, 2)
  })

  it("shows only the chart on the dashboard page", () => {
    const page = readFileSync(new URL("app/(dashboard)/dashboard/page.tsx", root), "utf8")
    const chart = readFileSync(new URL("components/dashboard-chart.tsx", root), "utf8")
    assert.match(page, /DashboardChart/)
    assert.equal(page.includes("StoredOrdersCard"), false)
    assert.equal(page.includes("B2bOrderNotices"), false)
    assert.equal(page.includes("DriverCorrectionNotices"), false)
    assert.match(chart, /data-dashboard-chart/)
    assert.match(chart, /await connection\(\)/)
    assert.equal(chart.includes("customer"), false)
  })
})
