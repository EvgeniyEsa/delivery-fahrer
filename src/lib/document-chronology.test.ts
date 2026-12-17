import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { appendChronology, documentChronology, type ChronologyDocument } from "./document-chronology.ts"

describe("office document chronology", () => {
  it("keeps the known papers with date, authority, year, amount and status", () => {
    const byType = new Map(documentChronology.map((row) => [row.type, row]))
    const trade = byType.get("Bescheid Gewerbesteuermessbetrag")
    assert.equal(trade?.date, "2025-12-17")
    assert.equal(trade?.authority, "Finanzamt Aachen-Stadt")
    assert.equal(trade?.year, 2023)
    assert.equal(trade?.amountEuro, 0)
    assert.equal(trade?.status, "keine Zahlung")
    assert.match(trade?.note ?? "", /4\.283/)
    assert.match(trade?.note ?? "", /11\.399/)

    const penalty = byType.get("Verspätungszuschlag Umsatzsteuer")
    assert.equal(penalty?.amountEuro, 35)
    assert.equal(penalty?.year, 2026)
    assert.equal(penalty?.status, "fällig 11.12.2026")

    const chamber = byType.get("Mitgliedsbeitrag")
    assert.equal(chamber?.authority, "IHK Aachen")
    assert.equal(chamber?.date, "2023-08-11")
    assert.equal(chamber?.amountEuro, 40)

    const guild = byType.get("Beitragsbescheid")
    assert.equal(guild?.authority, "BG Verkehr")
    assert.equal(guild?.date, "2025-04-13")
    assert.equal(guild?.amountEuro, 835.75)

    const wage = byType.get("Erinnerung Lohnsteuer-Anmeldung")
    assert.equal(wage?.date, "2026-02-09")
    assert.equal(wage?.authority, "Finanzamt Aachen-Stadt")
    assert.equal(wage?.year, 2025)
    assert.equal(wage?.amountEuro, 0)
    assert.equal(wage?.status, "nicht eingegangen, Frist war 12.01.2026")
  })

  it("adds a later document without changing the stored list", () => {
    const extra: ChronologyDocument = {
      date: "2026-12-16",
      type: "Erinnerung",
      authority: "Finanzamt Aachen-Stadt",
      year: 2026,
      amountEuro: 0,
      status: "zur Kenntnis",
      note: "",
    }
    const next = appendChronology(documentChronology, extra)
    assert.equal(documentChronology.length, 5)
    assert.equal(next.length, 6)
    assert.equal(next.at(-1)?.type, "Erinnerung")
    assert.deepEqual(
      next.map((row) => row.date),
      ["2023-08-11", "2025-04-13", "2025-12-17", "2026-02-09", "2026-11-30", "2026-12-16"],
    )
  })
})
