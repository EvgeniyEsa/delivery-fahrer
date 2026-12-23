import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { guessReceipt } from "./receipt-sort.ts"
import {
  applyInvoiceFacts,
  parseEmbeddedInvoice,
  readEmbeddedInvoice,
} from "./receipt-invoice.ts"

const invoiceXml = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice>
  <rsm:ExchangedDocument>
    <ram:ID>3023</ram:ID>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">20261123</udt:DateTimeString>
    </ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <ram:SellerTradeParty>
    <ram:Name>Bäckerei Heidbüchel</ram:Name>
  </ram:SellerTradeParty>
  <ram:BuyerTradeParty>
    <ram:Name>Brötli Lieferdienst</ram:Name>
  </ram:BuyerTradeParty>
  <ram:GrandTotalAmount>513.08</ram:GrandTotalAmount>
  <ram:DuePayableAmount>513.08</ram:DuePayableAmount>
</rsm:CrossIndustryInvoice>`

describe("embedded baker invoice", () => {
  it("reads the seller, amount and date from the electronic invoice", () => {
    assert.deepEqual(parseEmbeddedInvoice(invoiceXml), {
      seller: "Heidbüchel",
      amount: 513.08,
      date: "2026-11-23",
    })
  })

  it("does not use the buyer as the seller", () => {
    const facts = parseEmbeddedInvoice(invoiceXml)
    assert.equal(facts?.seller.includes("Brötli"), false)
    assert.equal(facts?.seller.includes("Lieferdienst"), false)
  })

  it("returns nothing when the electronic invoice has no seller or amount", () => {
    assert.equal(parseEmbeddedInvoice("<ram:BuyerTradeParty><ram:Name>Brötli Lieferdienst</ram:Name></ram:BuyerTradeParty>"), null)
    assert.equal(
      parseEmbeddedInvoice("<ram:SellerTradeParty><ram:Name>Bäckerei Heidbüchel</ram:Name></ram:SellerTradeParty>"),
      null,
    )
    assert.equal(parseEmbeddedInvoice("not an invoice"), null)
  })

  it("fills seller and amount and leaves the category for the person", () => {
    const printed = guessReceipt("Brötli Lieferdienst\nRechnungsnummer: 3023 23.11.2026\nRechnungsbetrag € 513,08")
    const filled = applyInvoiceFacts(printed, parseEmbeddedInvoice(invoiceXml))
    assert.equal(filled.seller, "Heidbüchel")
    assert.equal(filled.amount, 513.08)
    assert.equal(filled.date, "2026-11-23")
    assert.equal(filled.category, printed.category)
    assert.equal(filled.sure, printed.sure)
  })

  it("keeps the printed guess when there is no electronic invoice", () => {
    const printed = guessReceipt("Aral Tankstelle\nDiesel\nSumme: 64,20 €\n12.03.2026")
    assert.deepEqual(applyInvoiceFacts(printed, null), printed)
  })

  it("reads the electronic invoice attached to a baker PDF", async () => {
    const pdf = new Uint8Array(readFileSync(new URL("./fixtures/baker-invoice.pdf", import.meta.url)))
    assert.deepEqual(await readEmbeddedInvoice(pdf), {
      seller: "Heidbüchel",
      amount: 513.08,
      date: "2026-11-23",
    })
  })

  it("returns nothing for a PDF without an electronic invoice", async () => {
    const pdf = new Uint8Array(readFileSync(new URL("./fixtures/plain.pdf", import.meta.url)))
    assert.equal(await readEmbeddedInvoice(pdf), null)
  })

  it("asks the finance reader to fill seller and amount from the file", () => {
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(actions, /readEmbeddedInvoice/)
    assert.match(actions, /applyInvoiceFacts/)
  })
})
