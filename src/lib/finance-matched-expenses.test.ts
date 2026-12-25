import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { combinedFinance, financeReport, matchedAuszugExpenseEntries, periodYear } from "./finance-report.ts"

const period = periodYear(2026)

describe("Finanzbericht matched expense total", () => {
  it("adds every matched Auszug expense, including Amazon fees, and skips lines already in the books", () => {
    const added = matchedAuszugExpenseEntries(
      [
        { date: "2026-12-14", signed: -663.61, status: "matched", counterparty: "Amazon", purpose: "Amazon Gebühren" },
        { date: "2026-12-14", signed: -58.71, status: "matched", counterparty: "Amazon", purpose: "Amazon Werbung" },
        { date: "2026-12-14", signed: -4.53, status: "matched", counterparty: "Amazon", purpose: "Amazon FBA" },
        { date: "2026-12-14", signed: 2985.69, status: "matched", counterparty: "Amazon Payments", purpose: "Auszahlung" },
        { date: "2026-12-22", signed: -60.9, status: "matched", counterparty: "DHL", purpose: "Versand" },
        { date: "2026-12-21", signed: -6.19, status: "open", counterparty: "DHL", purpose: "Versand" },
        { date: "2026-12-20", signed: -9, status: "matched", private: true, counterparty: "Privat", purpose: "privat" },
        { date: "2026-11-03", signed: -100, status: "matched", counterparty: "Heidbüchel", purpose: "Printen" },
      ],
      [{ kind: "purchase", sort: "2026-11-03", party: "Heidbüchel", amount: 100 }],
      period,
    )
    assert.deepEqual(
      added.map((entry) => [entry.party, entry.amount]),
      [
        ["Amazon", 663.61],
        ["Amazon", 58.71],
        ["Amazon", 4.53],
        ["DHL", 60.9],
      ],
    )
    const books = financeReport([{ kind: "expense", sort: "2026-12-01", party: "DHL", amount: 119 }], period)
    const matched = financeReport(added, period)
    const report = combinedFinance([books, matched])
    assert.equal(report.expenseNet > books.expenseNet, true)
    assert.equal(Math.round((report.expenseNet - books.expenseNet) * 100) / 100, matched.expenseNet)
  })

  it("puts the matched Auszug expenses into the top Finanzbericht expense total", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(page, /matchedAuszugExpenseEntries\(auszug\.lines, bookedEntries, period\)/)
    assert.match(page, /FINANCE_LABELS\.expenses/)
    assert.match(page, /report\.expenseNet/)
    assert.equal(actions.includes("matchedAuszugExpenseEntries"), false)
  })
})
