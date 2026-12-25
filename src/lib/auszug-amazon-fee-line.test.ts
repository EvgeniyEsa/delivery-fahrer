import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { applyManualAuszugLinks } from "./auszug-receipt-link.ts"
import { auszugCategory } from "./finance-auszug.ts"
import { auszugShownBankLabel, lineColumn } from "./finance-bank.ts"
import { dropAuszugFile, keepAuszugOutsideUpload } from "./finance-documents.ts"

const feeLine = {
  id: "printen-2026-11-30-amazon-fee",
  date: "2026-11-30",
  amount: 1045.06,
  signed: -1045.06,
  direction: "out" as const,
  counterparty: "Amazon",
  purpose: "Gebühren für Verkaufen",
  printenExpense: true,
  column: "printen" as const,
  bankLabel: "Amazon",
}

const payout = {
  id: "printen-2026-11-30-118",
  date: "2026-11-30",
  amount: 2101.87,
  signed: 2101.87,
  direction: "in" as const,
  counterparty: "Zahlung von AMAZON PAYMENTS EUROPE S.C.A.",
  purpose: "",
  column: "printen" as const,
  bank: "revolut" as const,
}

describe("November Amazon fee line", () => {
  it("shows Amazon in the bank column and marks the line as a Printen expense", () => {
    assert.equal(auszugShownBankLabel(feeLine, "printen"), "Amazon")
    assert.equal(auszugShownBankLabel(payout, "printen"), "Revolut")
    assert.equal(lineColumn(feeLine), "printen")
    assert.equal(auszugCategory(feeLine), "printen")
    assert.equal(feeLine.signed, -1045.06)
    assert.equal(payout.signed, 2101.87)
  })

  it("keeps the Amazon fee line when the November Revolut statement is uploaded again", () => {
    const kept = keepAuszugOutsideUpload(
      [feeLine, payout],
      [{ date: "2026-11-30" }, { date: "2026-11-02" }],
      "printen",
      "revolut",
    )
    assert.deepEqual(kept.map((line) => line.id), ["printen-2026-11-30-amazon-fee"])
    const dropped = dropAuszugFile(
      [feeLine, payout],
      [{ id: "revolut-nov", column: "printen", bank: "revolut", months: ["2026-11"] }],
      "revolut-nov",
    )
    assert.deepEqual(dropped.lines.map((line) => line.id), ["printen-2026-11-30-amazon-fee"])
  })

  it("attaches the uploaded 1045.06 receipt to the fee line and leaves the payout unmatched", () => {
    const matched = applyManualAuszugLinks(
      {
        lines: [
          { ...feeLine, status: "open", receiptId: "", note: "" },
          { ...payout, status: "open", receiptId: "", note: "" },
        ],
        receipts: [{ receiptId: "fee-receipt", status: "open", lineId: "", note: "" }],
      },
      { "printen-2026-11-30-amazon-fee": "fee-receipt" },
      [{ id: "fee-receipt", date: "2026-11-30", dateRecognized: true, gross: 1045.06, seller: "Amazon" }],
    )
    assert.equal(matched.lines[0]?.status, "matched")
    assert.equal(matched.lines[0]?.receiptId, "fee-receipt")
    assert.equal(matched.lines[1]?.status, "open")
    assert.equal(matched.lines[1]?.signed, 2101.87)
  })

  it("reads the Amazon bank label in the Auszug row", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(inbox, /auszugShownBankLabel\(line, column\)/)
    assert.match(store, /bankLabel/)
  })
})
