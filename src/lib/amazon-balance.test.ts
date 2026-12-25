import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { amazonBalanceAsOfDay, amazonPayoutStatusLabel, getAmazonBalances, nextAmazonPayoutDate, parseAmazonBalances, parseAmazonBalanceUpdated, parseExpectedAmazonPayout, parseExpectedAmazonPayoutStatus } from "./amazon-balance.ts"

const env = {
  AMAZON_CLIENT_ID: "client-id-value",
  AMAZON_CLIENT_SECRET: "client-secret-value",
  AMAZON_REFRESH_TOKEN: "Atzr|refresh-token-value",
  AMAZON_SP_API_ENDPOINT: "https://sellingpartnerapi-eu.amazon.com",
  AMAZON_MARKETPLACE_ID: "A1PA6795UKMFR9",
}

const payload = {
  payload: {
    balances: [
      { balanceType: "TOTAL", amount: { currencyAmount: 3921.26, currencyCode: "EUR" } },
      { balanceType: "AVAILABLE", amount: { currencyAmount: 1313.39, currencyCode: "EUR" } },
      { balanceType: "DEFERRED", amount: { currencyAmount: 2607.87, currencyCode: "EUR" } },
      { balanceType: "RESERVED", amount: { currencyAmount: 2607.87, currencyCode: "EUR" } },
    ],
  },
}

describe("amazon balances", () => {
  it("reads available, total and deferred euro balances", () => {
    assert.deepEqual(parseAmazonBalances(payload), {
      available: 1313.39,
      total: 3921.26,
      deferred: 2607.87,
      currency: "EUR",
    })
  })

  it("asks Amazon for the available, total and deferred balances", async () => {
    const urls: string[] = []
    const result = await getAmazonBalances(env, async (url, init) => {
      urls.push(String(url))
      if (String(url).includes("/auth/o2/token")) {
        return new Response(JSON.stringify({ access_token: "access-token-value" }), { status: 200 })
      }
      assert.equal(String(init?.headers && (init.headers as Record<string, string>)["x-amz-access-token"]), "access-token-value")
      if (String(url).includes("/payouts/expected")) {
        return new Response(JSON.stringify({ expectedPayouts: [{ status: "SCHEDULED", scheduledDate: "2026-12-26T22:14:08.004Z" }] }), { status: 200 })
      }
      const type = new URL(String(url)).searchParams.get("balanceType")
      const amount = type === "TOTAL" ? 3921.26 : type === "DEFERRED" ? 2607.87 : 1313.39
      const lastUpdatedTime = type === "DEFERRED" ? "2026-12-23T18:10:00+01:00" : "2026-12-24T09:05:00+01:00"
      return new Response(
        JSON.stringify({
          payload: { balances: [{ balanceType: type, amount: { currencyAmount: amount, currencyCode: "EUR" }, lastUpdatedTime }] },
        }),
        { status: 200 },
      )
    })
    assert.equal(result.ok, true)
    if (result.ok) {
      assert.equal(result.available, 1313.39)
      assert.equal(result.total, 3921.26)
      assert.equal(result.deferred, 2607.87)
      assert.equal(result.totalAsOf, "2026-12-24")
      assert.equal(result.deferredAsOf, "2026-12-23")
      assert.equal(result.nextPayoutDate, "2026-12-26")
      assert.equal(result.nextPayoutStatus, "SCHEDULED")
    }
    assert.equal(urls.some((url) => url.includes("/payouts/expected")), true)
    assert.equal(urls.some((url) => url.includes("balanceType=AVAILABLE")), true)
    assert.equal(urls.some((url) => url.includes("balanceType=TOTAL")), true)
    assert.equal(urls.some((url) => url.includes("balanceType=DEFERRED")), true)
  })

  it("does not repeat Amazon secrets when the balance request fails", async () => {
    const result = await getAmazonBalances(env, async (url) => {
      if (String(url).includes("/auth/o2/token")) {
        return new Response(JSON.stringify({ access_token: "access-token-value" }), { status: 200 })
      }
      return new Response(JSON.stringify({ errors: [{ message: `denied ${env.AMAZON_CLIENT_SECRET}` }] }), { status: 403 })
    })
    assert.equal(result.ok, false)
    if (!result.ok) {
      assert.equal(result.error.includes(env.AMAZON_CLIENT_SECRET), false)
      assert.equal(result.error.includes("Atzr|refresh-token-value"), false)
    }
  })

  it("shows available, total and deferred balances in Finanzbericht", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const block = readFileSync(new URL("../components/finance-amazon-balance.tsx", import.meta.url), "utf8")
    assert.match(page, /getAmazonBalances/)
    assert.match(page, /FinanceAmazonBalance/)
    assert.match(block, /verfügbar/)
    assert.match(block, /Gesamt/)
    assert.match(block, /einbehalten/)
  })

  it("shows the live Amazon balance only in Brötli Printen", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const block = readFileSync(new URL("../components/finance-amazon-balance.tsx", import.meta.url), "utf8")
    const result = readFileSync(new URL("../components/finance-amazon-result.tsx", import.meta.url), "utf8")
    const live = readFileSync(new URL("../components/finance-amazon-live.tsx", import.meta.url), "utf8")
    const lieferung = page.slice(page.indexOf('column="lieferung"'), page.indexOf('column="garten"'))
    const garten = page.slice(page.indexOf('column="garten"'), page.indexOf('column="printen"'))
    const printen = page.slice(page.indexOf('column="printen"'), page.indexOf("</FinanceColumn>", page.indexOf('column="printen"')))
    const figuresAt = result.indexOf("sm:grid-cols-3")
    const balanceAt = result.indexOf("{balance}")
    const tableAt = result.indexOf("Колонка")
    assert.match(page, /getAmazonBalances/)
    assert.match(page, /balance=\{<FinanceAmazonBalance/)
    assert.match(live, /scope === "printen"/)
    assert.equal(figuresAt > 0 && balanceAt > figuresAt && tableAt > balanceAt, true)
    assert.equal(printen.includes("FinanceAmazonBalance"), false)
    assert.equal(lieferung.includes("FinanceAmazonBalance"), false)
    assert.equal(garten.includes("FinanceAmazonBalance"), false)
    assert.match(block, /Gesamt/)
    assert.match(block, /verfügbar/)
    assert.match(block, /einbehalten/)
    assert.match(block, /Amazon Payments/)
    assert.match(block, /#232F3E/)
    assert.match(block, /#FF9900/)
    assert.match(block, /amazon/)
    assert.match(block, /balances\.total/)
    assert.match(block, /balances\.available/)
    assert.match(block, /balances\.deferred/)
    assert.equal(block.indexOf("Gesamt") < block.indexOf("einbehalten"), true)
    assert.equal(block.indexOf("einbehalten") < block.indexOf("verfügbar"), true)
    assert.match(block, /nextPayoutDate/)
    assert.match(block, /nextPayoutStatus/)
    assert.match(block, /amazonPayoutStatusLabel/)
    assert.match(block, /totalAsOf/)
    assert.match(block, /deferredAsOf/)
    assert.match(block, /актуально на/)
    const gesamtAt = block.indexOf("Gesamt")
    const heldAt = block.indexOf("einbehalten")
    const freeAt = block.indexOf("verfügbar")
    const totalAsOfAt = block.indexOf("totalAsOf")
    const deferredAsOfAt = block.indexOf("deferredAsOf")
    const payoutAt = block.indexOf("nextPayoutDate")
    assert.equal(gesamtAt < totalAsOfAt && totalAsOfAt < heldAt, true)
    assert.equal(heldAt < deferredAsOfAt && deferredAsOfAt < freeAt, true)
    assert.equal(freeAt < payoutAt, true)
    assert.equal(block.includes("availableAsOf"), false)
    assert.equal(amazonPayoutStatusLabel("SCHEDULED"), "назначена")
    assert.equal(block.includes("26.12.2026"), false)
    assert.equal(block.includes("4988.34"), false)
    assert.equal(block.includes("2450.36"), false)
    assert.equal(block.includes("2537.98"), false)
    assert.equal(page.includes("4988.34"), false)
  })

  it("reads the Amazon balance update day for Gesamt and einbehalten", async () => {
    assert.equal(amazonBalanceAsOfDay("2026-12-24T09:05:00+01:00"), "2026-12-24")
    assert.equal(amazonBalanceAsOfDay("2026-12-23T23:30:00Z"), "2026-12-24")
    assert.equal(amazonBalanceAsOfDay(""), "")
    assert.deepEqual(parseAmazonBalanceUpdated({
      payload: {
        balances: [
          { balanceType: "TOTAL", lastUpdatedTime: "2026-12-24T09:05:00+01:00" },
          { balanceType: "DEFERRED", lastUpdatedTime: "2026-12-23T18:10:00+01:00" },
          { balanceType: "AVAILABLE", lastUpdatedTime: "2026-12-24T09:05:00+01:00" },
        ],
      },
    }), { TOTAL: "2026-12-24", DEFERRED: "2026-12-23", AVAILABLE: "2026-12-24" })
    const result = await getAmazonBalances(env, async (url) => {
      if (String(url).includes("/auth/o2/token")) {
        return new Response(JSON.stringify({ access_token: "access-token-value" }), { status: 200 })
      }
      if (String(url).includes("/payouts/expected")) {
        return new Response(JSON.stringify({ expectedPayouts: [] }), { status: 200 })
      }
      const type = new URL(String(url)).searchParams.get("balanceType")
      const amount = type === "TOTAL" ? 10 : type === "DEFERRED" ? 4 : 6
      return new Response(
        JSON.stringify({
          payload: { balances: [{ balanceType: type, amount: { currencyAmount: amount, currencyCode: "EUR" } }] },
        }),
        { status: 200 },
      )
    }, () => new Date("2026-12-24T17:20:00Z"))
    assert.equal(result.ok, true)
    if (result.ok) {
      assert.equal(result.totalAsOf, "2026-12-24")
      assert.equal(result.deferredAsOf, "2026-12-24")
      assert.equal(result.nextPayoutDate, "")
    }
  })

  it("reads the scheduled Amazon payout date and falls back to the next cycle", () => {
    assert.equal(parseExpectedAmazonPayout({ expectedPayouts: [{ status: "SCHEDULED", scheduledDate: "2026-12-26T22:14:08.004Z" }] }), "2026-12-26")
    assert.equal(parseExpectedAmazonPayoutStatus({ expectedPayouts: [{ status: "SCHEDULED", scheduledDate: "2026-12-26T22:14:08.004Z" }] }), "SCHEDULED")
    assert.equal(nextAmazonPayoutDate("2026-12-26", ["2026-12-14"], "2026-12-24"), "2026-12-26")
    assert.equal(nextAmazonPayoutDate("", ["2026-10-19", "2026-11-02", "2026-11-16", "2026-11-30", "2026-12-14"], "2026-12-24"), "2026-12-28")
    assert.equal(nextAmazonPayoutDate("", ["2026-12-14"], "2026-12-29"), "")
  })
})
