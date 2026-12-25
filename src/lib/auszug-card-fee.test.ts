import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugCardFeeSplit, parseAuszug } from "./finance-auszug.ts"

const fyrst = [
  "Umsätze",
  "Konto;Filial-/Kontonummer;IBAN;Währung",
  "FYRST BASE;210 0000000 00;DE00123456780000000000;EUR",
  "Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;Betrag",
  "1.12.2026;1.12.2026;Kartenzahlung;ABRECHNUNG KARTE;GROK XAI//PALO ALTO/US 28-11-2026T01:43:16 Entgelt 2,14 EUR;-117,64",
  "1.12.2026;1.12.2026;Kartenzahlung;ABRECHNUNG KARTE;Lidl sagt Danke//Aachen/DE 28-11-2026T15:37:16;-29,02",
  "26.11.2026;26.11.2026;Kartenzahlung;ABRECHNUNG KARTE;GROK XAI//PALO ALTO/US 25-11-2026T00:16:32 Entgelt 1,52 EUR;-83,79",
  "23.11.2026;23.11.2026;Kartenzahlung;ABRECHNUNG KARTE;GROK XAI//PALO ALTO/US 19-11-2026T04:53:52 Entgelt 0,57 EUR;-31,57",
].join("\n")

describe("First Bank card fee", () => {
  it("reads Entgelt from the GROK XAI booking and keeps the bank total", () => {
    const lines = parseAuszug(fyrst)
    const grok = lines.find((line) => line.date === "2026-12-01" && line.signed === -117.64)
    assert.equal(grok?.signed, -117.64)
    assert.equal(grok?.amount, 117.64)
    assert.match(grok?.purpose ?? "", /Entgelt 2,14 EUR/)
    assert.deepEqual(auszugCardFeeSplit(grok!), { payment: 115.5, fee: 2.14, total: 117.64 })
  })

  it("splits the other GROK card fees and leaves a shop payment without Entgelt whole", () => {
    const lines = parseAuszug(fyrst)
    const superLine = lines.find((line) => line.signed === -83.79)
    const premium = lines.find((line) => line.signed === -31.57)
    const shop = lines.find((line) => line.signed === -29.02)
    assert.deepEqual(auszugCardFeeSplit(superLine!), { payment: 82.27, fee: 1.52, total: 83.79 })
    assert.deepEqual(auszugCardFeeSplit(premium!), { payment: 31, fee: 0.57, total: 31.57 })
    assert.equal(auszugCardFeeSplit(shop!), null)
  })

  it("reads Entgelt Auslandseinsatz and ignores a fee that is not smaller than the booking", () => {
    assert.deepEqual(
      auszugCardFeeSplit({ signed: -16.24, purpose: "GROK XAI Entgelt Auslandseinsatz: 0,24 EUR" }),
      { payment: 16, fee: 0.24, total: 16.24 },
    )
    assert.equal(auszugCardFeeSplit({ signed: -2.14, purpose: "Entgelt 2,14 EUR" }), null)
    assert.equal(auszugCardFeeSplit({ signed: 117.64, purpose: "Entgelt 2,14 EUR" }), null)
    assert.equal(auszugCardFeeSplit({ signed: -117.64, purpose: "GROK XAI" }), null)
  })

  it("shows the subscription amount and the card fee next to each other in Auszug", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const row = inbox.slice(inbox.indexOf("function AuszugRow"), inbox.indexOf("function AuszugPaperclip"))
    assert.match(inbox, /auszugCardFeeSplit/)
    assert.match(row, /auszugCardFeeSplit\(line\)/)
    assert.match(row, /комиссия/)
    assert.match(row, /data-auszug-card-fee/)
    assert.match(row, /data-auszug-card-payment/)
    assert.equal(row.includes("formatPrice(line.signed)"), true)
  })
})
