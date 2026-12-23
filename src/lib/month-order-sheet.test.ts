import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { buildSummaryPdf } from "./note-pdf.ts"
import { describeQuantityChanges, monthOrderSummarySheet } from "./month-order-sheet.ts"

describe("month order summary download", () => {
  it("lists each date with the quantities from the order table", () => {
    const sheet = monthOrderSummarySheet({
      customer: "Boris Hamann",
      from: "2026-08-01",
      to: "2026-12-31",
      columns: [
        { key: "sesam", name: "Sesambrötchen" },
        { key: "mohn", name: "Mohnbrötchen" },
      ],
      days: [
        { day: "2026-11-28", address: "Wiedevenn 17", quantities: { sesam: 1, mohn: 1 } },
        { day: "2026-12-05", address: "Wiedevenn 17", quantities: { sesam: 1, mohn: 1 } },
      ],
      changes: [],
    })
    assert.equal(sheet.customer, "Boris Hamann")
    assert.equal(sheet.period, "01.08.2026 – 31.12.2026")
    assert.deepEqual(sheet.columns, ["Sesambrötchen", "Mohnbrötchen"])
    assert.deepEqual(
      sheet.lines.map((line) => [line.date, line.quantities]),
      [
        ["28.11.2026 Sa", ["1", "1"]],
        ["05.12.2026 Sa", ["1", "1"]],
      ],
    )
    assert.deepEqual(sheet.footers[0], { label: "Stück", values: ["2", "2"] })
    assert.equal(sheet.note, "Keine Änderungen.")
  })

  it("keeps the address on the date when the client has several places", () => {
    const sheet = monthOrderSummarySheet({
      customer: "Landhaus",
      from: "2026-12-01",
      to: "2026-12-31",
      columns: [{ key: "brot", name: "Brot" }],
      days: [
        { day: "2026-12-05", address: "Aachen", quantities: { brot: 2 } },
        { day: "2026-12-05", address: "Roetgen", quantities: { brot: 1 } },
      ],
      changes: [],
    })
    assert.deepEqual(
      sheet.lines.map((line) => line.date),
      ["05.12.2026 Sa · Aachen", "05.12.2026 Sa · Roetgen"],
    )
  })

  it("writes quantity changes into the downloaded summary", () => {
    assert.deepEqual(
      describeQuantityChanges(
        [{ name: "Sesambrötchen", quantity: 1 }],
        [
          { name: "Sesambrötchen", quantity: 2 },
          { name: "Croissant", quantity: 1 },
        ],
      ),
      ["Sesambrötchen 1 -> 2", "Croissant 0 -> 1"],
    )
    const sheet = monthOrderSummarySheet({
      customer: "Boris Hamann",
      from: "2026-12-01",
      to: "2026-12-31",
      columns: [{ key: "sesam", name: "Sesambrötchen" }],
      days: [{ day: "2026-12-05", address: "Wiedevenn 17", quantities: { sesam: 2 } }],
      changes: [{ day: "2026-12-05", address: "Wiedevenn 17", text: "Sesambrötchen 1 -> 2" }],
    })
    assert.match(sheet.note, /05\.12\.2026: Sesambrötchen 1 -> 2/)
  })

  it("builds a PDF named as the Zusammenfassung", () => {
    const sheet = monthOrderSummarySheet({
      customer: "Boris Hamann",
      from: "2026-11-01",
      to: "2026-11-30",
      columns: [{ key: "sesam", name: "Sesambrötchen" }],
      days: [{ day: "2026-11-28", address: "Wiedevenn 17", quantities: { sesam: 1 } }],
      changes: [],
    })
    const pdf = Buffer.from(buildSummaryPdf(sheet)).toString("latin1")
    assert.match(pdf, /Zusammenfassung/)
    assert.match(pdf, /Boris Hamann/)
    assert.match(pdf, /Sesambr/)
    const changed = monthOrderSummarySheet({
      customer: "Boris Hamann",
      from: "2026-12-01",
      to: "2026-12-31",
      columns: [{ key: "sesam", name: "Sesambrötchen" }],
      days: [{ day: "2026-12-05", address: "Wiedevenn 17", quantities: { sesam: 2 } }],
      changes: [{ day: "2026-12-05", address: "Wiedevenn 17", text: "Sesambrötchen 1 -> 2" }],
    })
    assert.match(Buffer.from(buildSummaryPdf(changed)).toString("latin1"), /nderungen/)
  })

  it("puts a download button on the date order table", () => {
    const table = readFileSync(new URL("../components/month-order-table.tsx", import.meta.url), "utf8")
    assert.match(table, /Скачать/)
    assert.match(table, /monthOrderSummarySheet/)
    assert.match(table, /buildSummaryPdf/)
    const orders = readFileSync(new URL("./month-orders.ts", import.meta.url), "utf8")
    assert.match(orders, /describeQuantityChanges/)
    assert.match(orders, /slipChanges/)
  })

  it("shows the Zusammenfassung with the chosen from and to dates", () => {
    const table = readFileSync(new URL("../components/month-order-table.tsx", import.meta.url), "utf8")
    assert.match(table, /<h2[^>]*>Zusammenfassung<\/h2>/)
    assert.match(table, /formatDay\(from\)\} – \{formatDay\(to\)/)
    const sheet = monthOrderSummarySheet({
      customer: "Boris Hamann",
      from: "2026-08-01",
      to: "2026-12-31",
      columns: [{ key: "sesam", name: "Sesambrötchen" }],
      days: [{ day: "2026-11-28", address: "Wiedevenn 17", quantities: { sesam: 1 } }],
      changes: [],
    })
    assert.equal(sheet.period, "01.08.2026 – 31.12.2026")
  })

  it("opens the assembled Rechnung for the chosen period", () => {
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    const assemble = board.slice(board.indexOf("function assemble"), board.indexOf("function refreshDraft"))
    assert.match(assemble, /prepareInvoiceDraft\(\{ clientKey, from, to \}\)/)
    assert.match(assemble, /setSelected\("draft"\)/)
    assert.match(assemble, /setReveal/)
    assert.match(board, /periodLabel: draft.periodLabel/)
  })
})
