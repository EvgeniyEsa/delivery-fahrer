import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { cache } from "react"

import { bakeryCodeForArticle, splitProductArticle, type BakeryCode } from "@/lib/product-article"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import type { Subscriber, SubscriberProduct } from "@/lib/subscriber-types"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export type { BakeryCode }

export const BAKERY_COLUMNS: Array<{ code: BakeryCode; name: string; sheet: string }> = [
  { code: "H", name: "Heidbüchel", sheet: "Heidbüchel" },
  { code: "M", name: "Moss", sheet: "Moss" },
  { code: "K", name: "Kockartz", sheet: "Kockartz" },
]

const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
]

// Month and day repeat every year. The source sheet stored these holidays as year 2000.
const CLOSURE_DAYS: Array<{ month: number; day: number; closed: BakeryCode[] }> = [
  { month: 1, day: 1, closed: ["H", "M", "K"] },
  { month: 4, day: 1, closed: ["H"] },
  { month: 4, day: 6, closed: ["H", "M"] },
  { month: 4, day: 18, closed: ["H", "M"] },
  { month: 4, day: 21, closed: ["H", "M"] },
  { month: 5, day: 1, closed: ["M"] },
  { month: 5, day: 14, closed: ["M"] },
  { month: 5, day: 20, closed: ["H"] },
  { month: 5, day: 25, closed: ["H", "M"] },
  { month: 5, day: 29, closed: ["M"] },
  { month: 6, day: 4, closed: ["M"] },
  { month: 6, day: 9, closed: ["H", "M"] },
  { month: 6, day: 19, closed: ["M"] },
  { month: 8, day: 12, closed: ["M"] },
  { month: 10, day: 3, closed: ["M"] },
  { month: 11, day: 1, closed: ["M"] },
  { month: 12, day: 25, closed: ["H", "M", "K"] },
  { month: 12, day: 26, closed: ["H", "M", "K"] },
  { month: 12, day: 27, closed: ["H"] },
]

const FILE = localDataPath("bakery-closures.json")
const OBJECT = "bakery-closures.json"
const BAKERY_CODES: BakeryCode[] = ["H", "M", "K"]

export type ClosureStore = {
  annual: Record<string, BakeryCode[]>
  blocked: string[]
  updatedAt: string
}

const CLOSED_BY_MONTH_DAY = new Map(
  CLOSURE_DAYS.map((entry) => [monthDayKey(entry.month, entry.day), entry.closed]),
)

export function closureRows(store: ClosureStore) {
  return CLOSURE_DAYS.map((entry) => {
    const key = monthDayKey(entry.month, entry.day)
    const closed = store.annual[key] ?? entry.closed
    return {
      key,
      label: `${entry.day} ${MONTHS[entry.month - 1]}`,
      closed,
    }
  })
}

export function blockedOrderDays(store: ClosureStore) {
  return store.blocked
}

export function closedBakeriesOn(isoDate: string, store: ClosureStore) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match?.[2] || !match[3]) return new Set<BakeryCode>()
  if (store.blocked.includes(isoDate)) return new Set<BakeryCode>(BAKERY_CODES)
  const key = `${match[2]}-${match[3]}`
  if (Object.prototype.hasOwnProperty.call(store.annual, key)) return new Set(store.annual[key] ?? [])
  return new Set(CLOSED_BY_MONTH_DAY.get(key) ?? [])
}

export function deliveryDayClosed(
  lines: Array<{ article?: string }>,
  isoDate: string,
  store: ClosureStore,
) {
  if (store.blocked.includes(isoDate)) return true
  const closed = closedBakeriesOn(isoDate, store)
  if (closed.size === 0) return false
  const codes = lines.flatMap((line) => {
    const code = bakeryCodeForArticle(line.article ?? "")
    return code ? [code] : []
  })
  if (codes.length === 0) return closed.size === BAKERY_CODES.length
  return codes.every((code) => closed.has(code))
}

export function subscriberClosedOn(subscriber: Subscriber, isoDate: string, store: ClosureStore) {
  if (store.blocked.includes(isoDate)) return true
  const closed = closedBakeriesOn(isoDate, store)
  if (closed.size === 0) return false
  const codes = subscriberBakeryCodes(subscriber)
  return codes.length > 0 && codes.every((code) => closed.has(code))
}

export function subscriberUsesMoss(subscriber: Subscriber) {
  if (subscriber.segment !== "b2b" || subscriber.archivedAt) return false
  const codes = subscriberBakeryCodes(subscriber)
  return codes.length > 0 && codes.every((code) => code === "M")
}

export async function toggleAnnualBakery(monthDay: string, code: BakeryCode) {
  if (!/^\d{2}-\d{2}$/.test(monthDay) || !CLOSED_BY_MONTH_DAY.has(monthDay)) {
    return { ok: false as const, error: "Этот день нельзя переключить." }
  }
  if (!BAKERY_CODES.includes(code)) return { ok: false as const, error: "Пекарня не найдена." }
  const store = copyStore(await readClosureStore())
  const current = new Set(store.annual[monthDay] ?? CLOSED_BY_MONTH_DAY.get(monthDay) ?? [])
  if (current.has(code)) current.delete(code)
  else current.add(code)
  store.annual[monthDay] = BAKERY_CODES.filter((item) => current.has(item))
  const written = await writeStore(store)
  if (!written) return { ok: false as const, error: "Не удалось сохранить статус." }
  return { ok: true as const }
}

export async function blockOrderDay(isoDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return { ok: false as const, error: "Выберите дату." }
  const store = copyStore(await readClosureStore())
  if (!store.blocked.includes(isoDate)) store.blocked.push(isoDate)
  store.blocked.sort()
  const written = await writeStore(store)
  if (!written) return { ok: false as const, error: "Не удалось закрыть день." }
  return { ok: true as const, blocked: store.blocked }
}

export async function unblockOrderDay(isoDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return { ok: false as const, error: "Выберите дату." }
  const store = copyStore(await readClosureStore())
  store.blocked = store.blocked.filter((day) => day !== isoDate)
  const written = await writeStore(store)
  if (!written) return { ok: false as const, error: "Не удалось открыть день." }
  return { ok: true as const, blocked: store.blocked }
}

export const readClosureStore = cache(async function readClosureStore(): Promise<ClosureStore> {
  const [localText, remoteText] = await Promise.all([readLocalText(), readStoredText(OBJECT)])
  return preferNewer(parseStore(localText), parseStore(remoteText))
})

function preferNewer(local: ClosureStore | null, remote: ClosureStore | null) {
  if (!local) return remote ?? emptyStore()
  if (!remote) return local
  if (remote.updatedAt > local.updatedAt) return remote
  return local
}

function emptyStore(): ClosureStore {
  return { annual: {}, blocked: [], updatedAt: "" }
}

function copyStore(store: ClosureStore): ClosureStore {
  return {
    annual: { ...store.annual },
    blocked: [...store.blocked],
    updatedAt: store.updatedAt,
  }
}

function parseStore(text: string | null): ClosureStore | null {
  if (!text) return null
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
    const record = parsed as { annual?: unknown; blocked?: unknown; updatedAt?: unknown }
    const annual: Record<string, BakeryCode[]> = {}
    if (record.annual && typeof record.annual === "object" && !Array.isArray(record.annual)) {
      for (const [key, value] of Object.entries(record.annual)) {
        if (!/^\d{2}-\d{2}$/.test(key) || !Array.isArray(value)) continue
        annual[key] = value.filter((code): code is BakeryCode => code === "H" || code === "M" || code === "K")
      }
    }
    const blocked = Array.isArray(record.blocked)
      ? record.blocked.filter((day): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day))
      : []
    const updatedAt = typeof record.updatedAt === "string" ? record.updatedAt : ""
    return { annual, blocked: [...new Set(blocked)].sort(), updatedAt }
  } catch {
    return null
  }
}

async function readLocalText() {
  try {
    return await readFile(FILE, "utf8")
  } catch {
    return null
  }
}

async function writeStore(store: ClosureStore) {
  store.updatedAt = new Date().toISOString()
  const body = `${JSON.stringify(store, null, 2)}\n`
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  const remote = await writeDataText(OBJECT, body)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}

function subscriberBakeryCodes(subscriber: Subscriber) {
  const fromProducts = unique(
    subscriber.products.flatMap((product) => {
      const code = productBakeryCode(product)
      return code ? [code] : []
    }),
  )
  if (fromProducts.length > 0) return fromProducts
  return bakeriesInText(subscriber.comment)
}

function productBakeryCode(product: SubscriberProduct): BakeryCode | "" {
  const article = product.article.trim()
    ? product.article
    : splitProductArticle(product.name).article
  return bakeryCodeForArticle(article)
}

function bakeriesInText(text: string): BakeryCode[] {
  const value = text.toLowerCase()
  const codes: BakeryCode[] = []
  if (/heidb|хальб/.test(value)) codes.push("H")
  if (/moss|мосс/.test(value)) codes.push("M")
  if (/kockartz|копкарц|kopkarz/.test(value)) codes.push("K")
  return codes
}

function unique(codes: BakeryCode[]) {
  return [...new Set(codes)]
}

function monthDayKey(month: number, day: number) {
  return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}
