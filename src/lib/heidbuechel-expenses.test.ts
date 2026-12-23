import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { listHeidbuechelExpenses, readHeidbuechelExpenses } from "./heidbuechel-expenses.ts"
import { localDataPath } from "./local-data-dir.ts"

describe("Heidbüchel purchase invoice", () => {
  it("links Rechnung 3050 to the saved PDF and the purchase price list", () => {
    const store = JSON.parse(readFileSync(localDataPath("heidbuechel-expenses.json"), "utf8"))
    const prices = JSON.parse(readFileSync(localDataPath("heidbuechel-prices.json"), "utf8"))
    const pdf = readFileSync(localDataPath("invoices/heidbuechel/2026-12-01-rechnung-3050.pdf"))
    const [record] = readHeidbuechelExpenses(store)
    assert.equal(record?.invoiceNumber, "3050")
    assert.equal(record?.invoiceDate, "2026-12-01")
    assert.equal(record?.amountGross, 488.48)
    assert.equal(record?.goodsValue, 456.52)
    assert.equal(record?.vat, 31.96)
    assert.equal(record?.pdf, "data/invoices/heidbuechel/2026-12-01-rechnung-3050.pdf")
    assert.equal(record?.storagePdf, "invoices/heidbuechel/2026-12-01-rechnung-3050.pdf")
    assert.equal(record?.priceList, "data/heidbuechel-prices.json")
    assert.equal(prices.invoiceNumber, "3050")
    assert.equal(prices.items.length, 39)
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF")
  })

  it("keeps only Heidbüchel purchase rows that name the PDF and the price list", () => {
    const rows = readHeidbuechelExpenses({
      records: [
        { kind: "purchase", party: "Heidbüchel", id: "ok", invoiceNumber: "3050", invoiceDate: "2026-12-01", amountGross: 488.48, pdf: "a.pdf", priceList: "prices.json" },
        { kind: "sale", party: "Heidbüchel", id: "sale", invoiceNumber: "1", invoiceDate: "2026-12-01", amountGross: 1, pdf: "a.pdf", priceList: "prices.json" },
        { kind: "purchase", party: "Moss", id: "other", invoiceNumber: "1", invoiceDate: "2026-12-01", amountGross: 1, pdf: "a.pdf", priceList: "prices.json" },
        { kind: "purchase", party: "Heidbüchel", id: "missing", invoiceNumber: "1", invoiceDate: "2026-12-01", amountGross: 1 },
      ],
    })
    assert.deepEqual(rows.map((row) => row.id), ["ok"])
    assert.deepEqual(readHeidbuechelExpenses(null), [])
  })

  it("loads the saved purchase from the expense file", async () => {
    const [record] = await listHeidbuechelExpenses()
    assert.equal(record?.id, "heidbuechel-rechnung-3050")
    assert.equal(record?.priceList, "data/heidbuechel-prices.json")
  })
})
