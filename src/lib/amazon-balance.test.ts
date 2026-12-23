import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { getAmazonBalances, parseAmazonBalances } from "./amazon-balance.ts"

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
      const type = new URL(String(url)).searchParams.get("balanceType")
      const amount = type === "TOTAL" ? 3921.26 : type === "DEFERRED" ? 2607.87 : 1313.39
      return new Response(
        JSON.stringify({
          payload: { balances: [{ balanceType: type, amount: { currencyAmount: amount, currencyCode: "EUR" } }] },
        }),
        { status: 200 },
      )
    })
    assert.equal(result.ok, true)
    if (result.ok) {
      assert.equal(result.available, 1313.39)
      assert.equal(result.total, 3921.26)
      assert.equal(result.deferred, 2607.87)
    }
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

  it("shows available, total and deferred balances on the Amazon page", () => {
    const page = readFileSync(new URL("../app/(dashboard)/amazon/page.tsx", import.meta.url), "utf8")
    assert.match(page, /loadAmazonBalances/)
    assert.match(page, /Доступно/)
    assert.match(page, /Общий баланс/)
    assert.match(page, /Отложено/)
    assert.match(page, /formatPrice/)
  })
})
