import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { expandBakeryReceipts } from "./receipt-split-store.ts"

const moss = {
  id: "11111111-1111-4111-8111-111111111111",
  savedAt: "2026-11-20T10:00:00.000Z",
  date: "2026-11-20",
  dateRecognized: true,
  seller: "Moss",
  category: "printen" as const,
  gross: 320.24,
  net: 299.29,
  vat: 20.95,
  rate: 7 as const,
  counted: true,
  fileName: "SR00023222.PDF",
}

const mixed = [
  "Bäckerei Moss GmbH",
  "Rechnung",
  "Rechnungs-Nr:",
  "00023222",
  "20.11.2026",
  "1 Brötchen 74 74 0,52 21,16",
  "15 Streuselbrötchen 12 12 1,50 9,90",
  "16 Rosinenbrötchen 12 12 1,40 9,24",
  "20 Dinkel-Chia-Brötchen 25 25 1,10 15,13",
  "26 Schoko-Streuselbrötchen 5 5 1,75 4,81",
  "29 Croissant 20 20 1,50 19,50",
  "30 Schokocreme-Croissant 2 2 2,50 3,25",
  "31 Laugenbrötchen 16 16 1,10 9,68",
  "39 Dinkel Kaiser 10 10 1,10 6,05",
  "51 Vollkornbrötchen 26 26 1,20 17,16",
  "53 Mürbchen 32 32 1,10 19,36",
  "72 Röggelchen 15 15 1,10 9,08",
  "80 Doppel Oben 13 13 1,10 7,87",
  "115 MOSS Baguette 1 1 3,00 1,65",
  "3601 Kräuter Printe 25 25 4,10 102,50 7 %",
  "3994 Kräuter-Mandel Möppchen 9 9 7,10 63,90",
  "Printen/Kekse 166,40 0,0",
  "Rechnungsbetrag: 320,24 €",
].join("\n")

describe("receipt parse cache", () => {
  it("splits a bakery receipt from cached text without reading the file", async () => {
    const rows = await expandBakeryReceipts([moss], { [moss.id]: mixed })
    assert.equal(rows.some((row) => row.category === "broetli" && row.gross === 153.84), true)
    assert.equal(rows.some((row) => row.category === "printen" && row.gross === 166.4), true)
  })

  it("leaves the stored receipt unchanged when the parse cache is empty", async () => {
    const rows = await expandBakeryReceipts([moss], {})
    assert.deepEqual(rows.map((row) => row.id), [moss.id])
    assert.equal(rows[0]?.gross, 320.24)
  })

  it("opens Finanzbericht from the receipt parse cache and Amazon order cache", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const split = readFileSync(new URL("./receipt-split-store.ts", import.meta.url), "utf8")
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    assert.match(page, /readReceiptParseCache/)
    assert.match(page, /readSavedAmazonOrders/)
    assert.match(page, /expandBakeryReceipts\(storedReceipts, parseCache\)/)
    assert.equal(split.includes("readReceiptFile"), false)
    assert.match(live, /fillFinanceReceiptParses/)
    assert.equal(live.includes("router.refresh"), false)
  })
})
