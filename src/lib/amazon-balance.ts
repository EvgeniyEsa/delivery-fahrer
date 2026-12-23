import { getLwaAccessToken } from "./amazon-sp-api.ts"

const DEFAULT_ENDPOINT = "https://sellingpartnerapi-eu.amazon.com"
const DEFAULT_MARKETPLACE = "A1PA6795UKMFR9"
const BALANCE_TYPES = ["AVAILABLE", "TOTAL", "DEFERRED"] as const

type Env = Record<string, string | undefined>
type FetchLike = typeof fetch
type BalanceType = (typeof BALANCE_TYPES)[number]

export type AmazonBalances =
  | { ok: true; available: number; total: number; deferred: number; currency: string }
  | { ok: false; error: string }

export function parseAmazonBalances(payload: unknown) {
  const found: Partial<Record<BalanceType, number>> = {}
  let currency = "EUR"
  for (const row of balanceRows(payload)) {
    const item = asRecord(row)
    const type = text(item.balanceType)
    if (type !== "AVAILABLE" && type !== "TOTAL" && type !== "DEFERRED") continue
    const amount = asRecord(item.amount)
    const value = Number(amount.currencyAmount)
    if (!Number.isFinite(value)) continue
    found[type] = Math.round(value * 100) / 100
    currency = text(amount.currencyCode) || currency
  }
  if (found.AVAILABLE == null || found.TOTAL == null || found.DEFERRED == null) return null
  return { available: found.AVAILABLE, total: found.TOTAL, deferred: found.DEFERRED, currency }
}

export async function getAmazonBalances(env: Env = process.env, fetchImpl: FetchLike = fetch): Promise<AmazonBalances> {
  const secrets = [text(env.AMAZON_CLIENT_ID), text(env.AMAZON_CLIENT_SECRET), text(env.AMAZON_REFRESH_TOKEN)]
  let token = ""
  try {
    token = await getLwaAccessToken(env, fetchImpl)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? redact(error.message, secrets) : "Amazon не выдал доступ" }
  }
  const endpoint = (text(env.AMAZON_SP_API_ENDPOINT) || DEFAULT_ENDPOINT).replace(/\/$/, "")
  const marketplace = text(env.AMAZON_MARKETPLACE_ID) || DEFAULT_MARKETPLACE
  const rows: unknown[] = []
  try {
    for (const balanceType of BALANCE_TYPES) {
      const query = new URLSearchParams({ balanceType, marketplaceIds: marketplace })
      const response = await fetchImpl(`${endpoint}/finances/2024-06-19/balances?${query}`, {
        headers: { "x-amz-access-token": token, accept: "application/json" },
        cache: "no-store",
      })
      const payload = (await response.json().catch(() => null)) as unknown
      if (!response.ok) {
        const errors = asRecord(payload).errors
        const message = text(asRecord(Array.isArray(errors) ? errors[0] : null).message)
        return { ok: false, error: redact(message || `Amazon не отдал суммы баланса (${response.status})`, [...secrets, token]) }
      }
      rows.push(...balanceRows(payload))
    }
    const parsed = parseAmazonBalances({ payload: { balances: rows } })
    if (!parsed) return { ok: false, error: "Amazon не отдал суммы баланса." }
    return { ok: true, ...parsed }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? redact(error.message, [...secrets, token]) : "Amazon не отдал суммы баланса." }
  }
}

function balanceRows(payload: unknown) {
  const root = asRecord(payload)
  const body = asRecord(root.payload ?? payload)
  return Array.isArray(body.balances) ? body.balances : []
}

function asRecord(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function redact(message: string, secrets: string[]) {
  return secrets.filter(Boolean).reduce((text, secret) => text.split(secret).join("[скрыто]"), message)
}
