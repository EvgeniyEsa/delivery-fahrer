import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { parseAuszug } from "./finance-auszug.ts"
import {
  auszugMonthGroups,
  auszugMonthLabel,
  auszugMonthsToReplace,
  auszugYears,
  dropAuszugFile,
  dropAuszugFilesForYear,
  dropAuszugYear,
  dropReceipt,
  keepAuszugFilesOutsideUpload,
  keepAuszugOutsideUpload,
} from "./finance-documents.ts"

const sparkasse = [
  '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer";"BLZ";"Betrag";"Waehrung";"Info"',
  '"DE12";"02.01.2025";"02.01.2025";"Lastschrift";"Rechnung 3023";"Heidbuechel";;;"-488,48";"EUR";"Umsatz gebucht"',
  '"DE12";"03.01.2026";"03.01.2026";"Gutschrift";"Abo Januar";"Boris Hamann";;;"46,50";"EUR";"Umsatz gebucht"',
].join("\n")

describe("Finanzbericht documents", () => {
  it("keeps the statement year from the booking dates, not from the upload day", () => {
    const lines = parseAuszug(sparkasse)
    assert.deepEqual(auszugYears(lines), [2025, 2026])
    assert.equal(lines.every((line) => line.date.startsWith("2025-") || line.date.startsWith("2026-")), true)
  })

  it("deletes one Auszug year and leaves the other year in place", () => {
    const lines = parseAuszug(sparkasse)
    const kept = dropAuszugYear(lines, 2025)
    assert.equal(kept.length, 1)
    assert.equal(kept[0]?.date, "2026-01-03")
    assert.deepEqual(dropAuszugYear(lines, 2024), lines)
    assert.deepEqual(dropAuszugYear(lines, 2026).map((line) => line.date), ["2025-01-02"])
  })

  it("keeps October when November of the same bank is uploaded", () => {
    const october = [
      { id: "oct", date: "2026-10-30", bank: "first" as const, column: "garten" as const },
      { id: "oct-2", date: "2026-10-02", bank: "first" as const, column: "garten" as const },
    ]
    const november = [{ date: "2026-11-30" }, { date: "2026-11-02" }]
    const kept = keepAuszugOutsideUpload(october, november, "garten", "first")
    assert.deepEqual(kept.map((line) => line.id), ["oct", "oct-2"])
    const again = keepAuszugOutsideUpload(
      [...october, { id: "nov", date: "2026-11-30", bank: "first" as const, column: "garten" as const }],
      [{ date: "2026-10-15" }],
      "garten",
      "first",
    )
    assert.deepEqual(again.map((line) => line.id), ["nov"])
  })

  it("does not let one late October booking wipe the October statement", () => {
    const october = Array.from({ length: 32 }, (_, index) => ({
      id: `oct-${index}`,
      date: "2026-10-15",
      bank: "first" as const,
      column: "garten" as const,
    }))
    const november = [{ date: "2026-10-31" }, ...Array.from({ length: 37 }, () => ({ date: "2026-11-12" }))]
    assert.deepEqual([...auszugMonthsToReplace(november, october)], ["2026-11"])
    assert.equal(keepAuszugOutsideUpload(october, november, "garten", "first").length, 32)
  })

  it("keeps the other bank and the other column when one statement is replaced", () => {
    const current = [
      { id: "paypal", date: "2026-10-04", bank: "paypal" as const, column: "lieferung" as const },
      { id: "bank", date: "2026-10-04", bank: "commerzbank" as const, column: "lieferung" as const },
      { id: "garden", date: "2026-10-04", bank: "first" as const, column: "garten" as const },
    ]
    const kept = keepAuszugOutsideUpload(current, [{ date: "2026-10-20" }], "lieferung", "commerzbank")
    assert.deepEqual(kept.map((line) => line.id), ["paypal", "garden"])
  })

  it("keeps October, November and December as separate months", () => {
    const groups = auszugMonthGroups([
      { date: "2026-11-02" },
      { date: "2026-10-30" },
      { date: "2026-12-01" },
      { date: "2026-10-03" },
    ])
    assert.deepEqual(
      groups.map((group) => [group.month, group.lines.map((line) => line.date)]),
      [
        ["2026-12", ["2026-12-01"]],
        ["2026-11", ["2026-11-02"]],
        ["2026-10", ["2026-10-30", "2026-10-03"]],
      ],
    )
  })

  it("puts December and the newest day first", () => {
    const groups = auszugMonthGroups([
      { date: "2026-10-30" },
      { date: "2026-12-01" },
      { date: "2026-11-02" },
      { date: "2026-12-24" },
      { date: "2026-12-18" },
    ])
    assert.deepEqual(
      groups.map((group) => [group.month, group.lines.map((line) => line.date)]),
      [
        ["2026-12", ["2026-12-24", "2026-12-18", "2026-12-01"]],
        ["2026-11", ["2026-11-02"]],
        ["2026-10", ["2026-10-30"]],
      ],
    )
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /right\.localeCompare\(left\)/)
  })

  it("keeps both statement files and names the month", () => {
    const files = [
      { id: "oct", column: "garten", bank: "first", months: ["2026-10"] },
      { id: "nov", column: "garten", bank: "first", months: ["2026-11"] },
      { id: "bank", column: "lieferung", bank: "commerzbank", months: ["2026-10"] },
    ]
    const kept = keepAuszugFilesOutsideUpload(files, "garten", "first", new Set(["2026-11"]))
    assert.deepEqual(kept.map((file) => file.id), ["oct", "bank"])
    assert.deepEqual(
      dropAuszugFilesForYear(files, 2026, "garten").map((file) => file.id),
      ["bank"],
    )
    assert.equal(auszugMonthLabel("2026-10"), "октябрь 2026")
    assert.equal(auszugMonthLabel("2026-11"), "ноябрь 2026")
  })

  it("deletes one receipt and leaves the other receipts", () => {
    const rows = [
      { id: "fuel", date: "2025-03-12" },
      { id: "printen", date: "2025-04-01" },
    ]
    assert.deepEqual(dropReceipt(rows, "fuel").map((row) => row.id), ["printen"])
    assert.deepEqual(dropReceipt(rows, "missing"), rows)
    assert.deepEqual(dropReceipt(rows, ""), rows)
  })

  it("deletes one uploaded statement and all of its bookings", () => {
    const lines = [
      { id: "dec-dhl", date: "2026-12-23", bank: "revolut" as const, column: "printen" as const },
      { id: "dec-karton", date: "2026-12-22", bank: "revolut" as const, column: "printen" as const },
      { id: "nov-dhl", date: "2026-11-30", bank: "revolut" as const, column: "printen" as const },
      { id: "garden", date: "2026-12-02", bank: "first" as const, column: "garten" as const },
    ]
    const files = [
      { id: "pdf-dec", fileKey: "finance-auszug/pdf-dec", column: "printen", bank: "revolut", months: ["2026-12"] },
      { id: "csv-nov", fileKey: "finance-auszug/csv-nov", column: "printen", bank: "revolut", months: ["2026-11"] },
      { id: "garden-dec", fileKey: "finance-auszug/garden-dec", column: "garten", bank: "first", months: ["2026-12"] },
    ]
    const dropped = dropAuszugFile(lines, files, "pdf-dec")
    assert.deepEqual(dropped.files.map((file) => file.id), ["csv-nov", "garden-dec"])
    assert.deepEqual(dropped.lines.map((line) => line.id), ["nov-dhl", "garden"])
    assert.equal(dropped.removed, 2)
    const missing = dropAuszugFile(lines, files, "missing")
    assert.deepEqual(missing.lines.map((line) => line.id), lines.map((line) => line.id))
    assert.equal(missing.removed, 0)
    const shared = dropAuszugFile(
      lines,
      [...files, { id: "pdf-dec-2", fileKey: "finance-auszug/pdf-dec-2", column: "printen", bank: "revolut", months: ["2026-12"] }],
      "pdf-dec",
    )
    assert.equal(shared.lines.some((line) => line.id === "dec-dhl"), true)
    assert.equal(shared.files.some((file) => file.id === "pdf-dec"), false)
  })

  it("puts delete on the Finanzbericht receipt list and next to each Auszug file", () => {
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const auszug = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(actions, /deleteFinanceReceipt/)
    assert.match(actions, /deleteFinanceAuszugYear/)
    assert.match(actions, /deleteFinanceAuszugFile/)
    assert.match(receipts, /deleteFinanceReceipt/)
    assert.match(receipts, /Удалить/)
    assert.match(auszug, /deleteFinanceAuszugYear/)
    assert.match(auszug, /deleteFinanceAuszugFile/)
    assert.match(auszug, /Удалить выписку/)
    assert.match(auszug, /DeleteAuszugFile/)
    assert.match(store, /dropAuszugFile/)
    assert.match(store, /deleteAuszugFile/)
  })
})
