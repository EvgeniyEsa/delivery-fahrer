import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  AUSZUG_CATEGORY_LABELS,
  applyAuszugCategory,
  auszugBetriebsausgabeExpenseLines,
  auszugCategory,
  isAuszugCategory,
  preserveAuszugCategory,
} from "./finance-auszug.ts"
import { financeAmazonResult, scopeFinanceAmazonResult } from "./finance-amazon.ts"

const refund = {
  id: "lieferung-2026-12-25-8",
  date: "2026-12-25",
  amount: 199,
  signed: 199,
  direction: "in" as const,
  counterparty: "PayPal",
  purpose: "Erhaltene Rückzahlungen",
  column: "lieferung" as const,
  bank: "paypal" as const,
  betriebsausgabeExpense: true,
}

const anderePlus = {
  id: "lieferung-2026-12-25-10",
  date: "2026-12-25",
  amount: 199,
  signed: 199,
  direction: "in" as const,
  counterparty: "PayPal",
  purpose: "Andere",
  column: "lieferung" as const,
  bank: "paypal" as const,
}

const monitor = {
  id: "lieferung-2026-12-25-9",
  date: "2026-12-25",
  amount: 199,
  signed: -199,
  direction: "out" as const,
  counterparty: "PayPal",
  purpose: "Andere",
  column: "lieferung" as const,
  bank: "paypal" as const,
  betriebsausgabeExpense: true,
}

describe("PayPal monitor refund as storno", () => {
  it("offers Storno in the booking category list", () => {
    assert.equal(AUSZUG_CATEGORY_LABELS.storno, "Storno")
    assert.equal(isAuszugCategory("storno"), true)
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    assert.match(select, /"storno"/)
  })

  it("marks the refund and the green Andere line as storno and leaves one Betriebsausgabe expense of 199", () => {
    const booked = [
      applyAuszugCategory([refund], refund.id, "storno")[0]!,
      applyAuszugCategory([anderePlus], anderePlus.id, "storno")[0]!,
      monitor,
    ]
    assert.equal(auszugCategory(booked[0]!), "storno")
    assert.equal(booked[0]?.betriebsausgabeExpense, false)
    assert.equal(auszugCategory(booked[1]!), "storno")
    assert.equal(auszugCategory(booked[2]!), "betriebsausgabe")
    const expenses = auszugBetriebsausgabeExpenseLines(booked)
    assert.equal(expenses.length, 1)
    assert.equal(expenses[0]?.signed, -199)
    assert.equal(expenses[0]?.id, monitor.id)
  })

  it("keeps the refund out of Brötli income and lets the storno cancel the monitor expense", () => {
    const booked = [
      applyAuszugCategory([refund], refund.id, "storno")[0]!,
      applyAuszugCategory([anderePlus], anderePlus.id, "storno")[0]!,
      monitor,
    ]
    const result = scopeFinanceAmazonResult(financeAmazonResult({ year: 2026, quarter: 4, orders: [], lines: booked }), "lieferung")
    assert.equal(result.income, 0)
    assert.equal(result.expenses, 0)
    assert.equal(result.result, 0)
  })

  it("keeps the storno mark when the same PayPal booking is uploaded again", () => {
    const marked = applyAuszugCategory([refund], refund.id, "storno")
    const again = [{ ...refund, id: "again", betriebsausgabeExpense: false }]
    assert.equal(auszugCategory(preserveAuszugCategory(marked, again)[0]!), "storno")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(store, /storno/)
  })
})
