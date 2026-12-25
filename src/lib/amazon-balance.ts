import { getLwaAccessToken } from "./amazon-sp-api.ts"

const DEFAULT_ENDPOINT = "https://sellingpartnerapi-eu.amazon.com"
const DEFAULT_MARKETPLACE = "A1PA6795UKMFR9"
const BALANCE_TYPES = ["AVAILABLE", "TOTAL", "DEFERRED"] as const

type Env = Record<string, string | undefined>
type FetchLike = typeof fetch
type BalanceType = (typeof BALANCE_TYPES)[number]

export type AmazonBalances =
  | { ok: true; available: number; total: number; deferred: number; currency: string; totalAsOf: string; deferredAsOf: string; nextPayoutDate: string; nextPayoutStatus: string }
  | { ok: false; error: string }

function expectedPayoutRows(payload: unknown) {
  const root = asRecord(payload)
  const body = asRecord(root.payload ?? payload)
  return Array.isArray(body.expectedPayouts) ? body.expectedPayouts : Array.isArray(root.expectedPayouts) ? root.expectedPayouts : []
}

function expectedPayoutChoice(payload: unknown) {
  return expectedPayoutRows(payload)
    .map((row) => {
      const item = asRecord(row)
      return { date: berlinDay(text(item.scheduledDate)), status: text(item.status) }
    })
    .filter((row) => row.date)
    .sort((left, right) => left.date.localeCompare(right.date))[0] ?? { date: "", status: "" }
}

export function parseExpectedAmazonPayout(payload: unknown) {
  return expectedPayoutChoice(payload).date
}

export function parseExpectedAmazonPayoutStatus(payload: unknown) {
  return expectedPayoutChoice(payload).status
}

export function amazonPayoutStatusLabel(status: string) {
  if (status === "SCHEDULED") return "назначена"
  return status
}

export function nextAmazonPayoutDate(apiDate: string, payoutDates: string[], today: string) {
  if (apiDate && apiDate >= today) return apiDate
  const last = payoutDates.filter((date) => date && date <= today).sort().at(-1)
  if (!last) return ""
  const next = addDays(last, 14)
  return next >= today ? next : ""
}

export function amazonPayoutDates(lines: Array<{ date: string; signed: number; counterparty?: string; purpose?: string }>) {
  return lines
    .filter((line) => line.signed > 0 && /amazon/i.test(`${line.counterparty ?? ""} ${line.purpose ?? ""}`))
    .map((line) => line.date)
    .filter(Boolean)
}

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

export function amazonBalanceAsOfDay(value: string) {
  return berlinDay(value)
}

export function parseAmazonBalanceUpdated(payload: unknown) {
  const found: Partial<Record<BalanceType, string>> = {}
  for (const row of balanceRows(payload)) {
    const item = asRecord(row)
    const type = text(item.balanceType)
    if (type !== "AVAILABLE" && type !== "TOTAL" && type !== "DEFERRED") continue
    const day = amazonBalanceAsOfDay(text(item.lastUpdatedTime))
    if (day) found[type] = day
  }
  return found
}

export async function getAmazonBalances(env: Env = process.env, fetchImpl: FetchLike = fetch, now: () => Date = () => new Date()): Promise<AmazonBalances> {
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
    const updated = parseAmazonBalanceUpdated({ payload: { balances: rows } })
    const fetchedDay = berlinDay(now().toISOString())
    const expected = await readExpectedPayout(endpoint, marketplace, token, fetchImpl)
    return {
      ok: true,
      ...parsed,
      totalAsOf: updated.TOTAL || fetchedDay,
      deferredAsOf: updated.DEFERRED || fetchedDay,
      nextPayoutDate: expected.date,
      nextPayoutStatus: expected.status,
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? redact(error.message, [...secrets, token]) : "Amazon не отдал суммы баланса." }
  }
}

async function readExpectedPayout(endpoint: string, marketplace: string, token: string, fetchImpl: FetchLike) {
  try {
    const query = new URLSearchParams({ marketplaceIds: marketplace })
    const response = await fetchImpl(`${endpoint}/finances/transfers/2024-06-01/payouts/expected?${query}`, {
      headers: { "x-amz-access-token": token, accept: "application/json" },
      cache: "no-store",
    })
    if (!response.ok) return { date: "", status: "" }
    const payload = await response.json().catch(() => null)
    return { date: parseExpectedAmazonPayout(payload), status: parseExpectedAmazonPayoutStatus(payload) }
  } catch {
    return { date: "", status: "" }
  }
}

function berlinDay(value: string) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(date)
}

function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return ""
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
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
