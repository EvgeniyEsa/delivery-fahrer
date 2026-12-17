import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { applyBilledPeriod, mergeSameArticle, purchaseRowFromText } from "./printen-article.ts"

describe("same article becomes one row", () => {
  it("adds up 1047 and leaves the single 1065 from the Heidbüchel invoice", () => {
    const lines = [
      "10 Prinzessprinten von freitag 20/11 1047 4,20 30 % 29,40",
      "28 Prinzessprinten 1047 4,20 30 % 82,32",
      "30 Dinkelprinten 1065 4,65 30 % 97,65",
    ].map((row) => purchaseRowFromText(row))
    assert.equal(lines.every((line) => line != null), true)
    const merged = mergeSameArticle(lines.flatMap((line) => line ?? []))
    const prinzess = merged.find((line) => line.article === "1047")
    const dinkel = merged.find((line) => line.article === "1065")
    assert.equal(prinzess?.article, "1047")
    assert.equal(prinzess?.item, "Prinzessprinten")
    assert.equal(prinzess?.quantity, 38)
    assert.equal(prinzess?.amount, 111.72)
    assert.equal(dinkel?.quantity, 30)
    assert.equal(dinkel?.amount, 97.65)
    assert.equal(merged.filter((line) => line.article === "1047").length, 1)
  })

  it("adds a second 1065 into the same row", () => {
    const merged = mergeSameArticle(
      [
        purchaseRowFromText("30 Dinkelprinten 1065 4,65 30 % 97,65"),
        purchaseRowFromText("8 Dinkelprinten von freitag 20/11 1065 4,65 30 % 26,04"),
      ].flatMap((line) => line ?? []),
    )
    assert.equal(merged.length, 1)
    assert.equal(merged[0]?.article, "1065")
    assert.equal(merged[0]?.item, "Dinkelprinten")
    assert.equal(merged[0]?.quantity, 38)
    assert.equal(merged[0]?.amount, 123.69)
  })

  it("books Verrechnete Lieferungen in the delivery month, not the invoice date", () => {
    const text = "Datum: 01.12.2026\nVerrechnete Lieferungen vom 24.11. bis 30.11.26\n28 Prinzessprinten 1047 4,20 30 % 82,32"
    const [line] = applyBilledPeriod([{ date: "2026-12-01", item: "Prinzessprinten", quantity: 38, unit: 4.2, amount: 111.72, discount: 30, article: "1047" }], text, 2026)
    assert.equal(line?.date, "2026-11-30")
  })

  it("keeps the invoice date when the Rechnung has no delivery comment", () => {
    const text = "Datum: 01.12.2026\n28 Prinzessprinten 1047 4,20 30 % 82,32"
    const [line] = applyBilledPeriod([{ date: "2026-12-01", item: "Prinzessprinten", quantity: 28, unit: 4.2, amount: 82.32, discount: 30, article: "1047" }], text, 2026)
    assert.equal(line?.date, "2026-12-01")
  })
})
