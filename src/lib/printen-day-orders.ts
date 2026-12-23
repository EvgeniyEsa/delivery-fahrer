import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { printenItemSort } from "@/lib/printen-ledger"
import { printenIsHidden, type HiddenPrinten } from "@/lib/printen-hidden"
import { printenDisplayName, type PrintenName } from "@/lib/printen-name-map"
import { HEIDBUCHEL_PRICES } from "@/lib/printen-prices"
import { hiddenPrintenKonfekt, type StockRow } from "@/lib/printen-ledger-types"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const PARTIES = ["Heidbüchel", "Kockartz", "Moss"]

export function printenDayChangesClosed(day: string, now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now)
  if (day < today) return true
  if (day > today) return false
  const hourText = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(now)
    .find((part) => part.type === "hour")?.value
  const hour = Number(hourText)
  return (hour === 24 ? 0 : hour) >= 12
}

const HIDDEN_FROM_ORDER = new Set([
  "Butterspekulatius",
  "Delikatessprinten",
  "Engel",
  "Kräuter-Mandel-Moppen",
  "Kräuterwichtel",
  "Makronen",
  "Mandelspekulatius",
  "Mandelsplitter 100 g",
  "Möpchen",
  "Nußprinten dkl.",
  "Nußprinten voll./dkl.",
  "Nußprinten weiß",
  "Öcher Florentiner",
  "Printenmann Kräuter Gr. 0",
  "Printenmann Kräuter Gr. 1",
  "Printenmann Kräuter Gr. 2",
  "Printenmann Kräuter Gr. 3, mit Brett",
  "Printenmann Nuß Gr. 0",
  "Printenmann Nuß Gr. 1",
  "Printenmann Nuß Gr. 2",
  "Printenmann Nuß Gr. 3, mit Brett",
  "Printenmann Schoko Gr. 0",
  "Printenmann Schoko Gr. 1",
  "Printenmann Schoko Gr. 2",
  "Printenmann Schoko Gr. 3, mit Brett",
  "Schneemänner",
  "Schokomann mit Gesicht gr.",
  "Schokomann mit Gesicht kl.",
  "Schokowichtel",
  "Spekulatiusmann Nr. 1",
  "Spekulatiusmann Nr. 2",
  "Spekulatiusmann Nr. 3, около 40 см",
  "Spritzgebäck",
  "Stollen 1000 g",
  "Stollen 500 g",
  "Stollen 500 g ohne Marzipan",
  "Stollen 750 g",
  "Stollen, 250 g",
  "Stollenkonfekt",
  "Weichprinten gem.",
  "Weichprinten gemischt",
  "Weichprinten voll./dkl.",
  "Weichprinten weiß",
])

function hiddenOrderItem(item: string) {
  return HIDDEN_FROM_ORDER.has(item) || hiddenPrintenKonfekt(item)
}

export function printenOrderCatalog(
  stock: StockRow[],
  names: readonly PrintenName[] = [],
  hidden: readonly HiddenPrinten[] = [],
) {
  const gone = (party: string, item: string) => printenIsHidden(party, item, hidden)
  const rows = stock
    .filter((row) => PARTIES.includes(row.party) && !hiddenOrderItem(row.item) && !gone(row.party, row.item))
    .map((row) => ({ party: row.party, item: printenDisplayName(row.party, row.item, names) }))
  for (const price of HEIDBUCHEL_PRICES) {
    const item = printenDisplayName("Heidbüchel", price.item, names)
    if (hiddenOrderItem(price.item) || hiddenOrderItem(item) || gone("Heidbüchel", item)) continue
    if (rows.some((row) => row.party === "Heidbüchel" && row.item === item)) continue
    rows.push({ party: "Heidbüchel", item })
  }
  const gift = printenDisplayName("Moss", "Geschenkbox Holzbox 1", names)
  if (!hiddenOrderItem(gift) && !gone("Moss", gift) && !rows.some((row) => row.party === "Moss" && row.item === gift)) {
    rows.push({ party: "Moss", item: gift })
  }
  return rows.sort(
    (left, right) => PARTIES.indexOf(left.party) - PARTIES.indexOf(right.party) || printenItemSort(left.item, right.item),
  )
}

export function printenRowKey(party: string, item: string) {
  return `${party}\u0000${item}`
}

export function mergePrintenOrder(saved: readonly string[], visible: readonly string[]) {
  const visibleSet = new Set(visible)
  const queue = visible.filter((key, index) => visible.indexOf(key) === index)
  const used = new Set<string>()
  const result: string[] = []
  for (const key of saved) {
    if (used.has(key)) continue
    if (!visibleSet.has(key)) {
      result.push(key)
      used.add(key)
      continue
    }
    const next = queue.find((item) => !used.has(item))
    if (!next) continue
    queue.splice(queue.indexOf(next), 1)
    result.push(next)
    used.add(next)
  }
  for (const key of queue) {
    if (used.has(key)) continue
    result.push(key)
    used.add(key)
  }
  return result
}

export function orderPrintenRows<T extends { party: string; item: string }>(rows: T[], order: readonly string[]) {
  const rank = new Map<string, number>()
  for (const [index, key] of order.entries()) {
    if (!rank.has(key)) rank.set(key, index)
  }
  const parties: string[] = []
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(row.party)
    if (group) group.push(row)
    else {
      parties.push(row.party)
      groups.set(row.party, [row])
    }
  }
  return parties.flatMap((party) =>
    groups.get(party)!.slice().sort((left, right) => {
      const leftRank = rank.get(printenRowKey(left.party, left.item))
      const rightRank = rank.get(printenRowKey(right.party, right.item))
      if (leftRank == null && rightRank == null) return printenItemSort(left.item, right.item)
      if (leftRank == null) return 1
      if (rightRank == null) return -1
      return leftRank - rightRank
    }),
  )
}

const ORDER_OBJECT = "printen-item-order.json"
const ORDER_FILE = localDataPath("printen-item-order.json")

export async function renamePrintenOrderItem(party: string, from: string, to: string) {
  const order = await readPrintenItemOrder()
  const fromKey = printenRowKey(party, from)
  const toKey = printenRowKey(party, to)
  if (order.includes(fromKey)) {
    const next = order.flatMap((key) => {
      if (key !== fromKey) return [key]
      return order.includes(toKey) ? [] : [toKey]
    })
    if (!(await writePrintenItemOrder(next))) return false
  }
  const store = await readStore()
  if (!store) return true
  const days = store.days.map((day) => ({
    ...day,
    lines: renamedOrderLines(day.lines, party, from, to),
    versions: day.versions.map((version, index) =>
      index === day.versions.length - 1
        ? { ...version, lines: version.lines.map((line) => ({ ...line, name: renamedSlipName(line.name, party, from, to) })) }
        : version,
    ),
  }))
  return writeStore({ updatedAt: new Date().toISOString(), days })
}

function renamedOrderLines(lines: PrintenDayLine[], party: string, from: string, to: string) {
  const next: PrintenDayLine[] = []
  for (const line of lines) {
    if (line.party !== party || line.item !== from) {
      next.push(line)
      continue
    }
    const existing = next.find((row) => row.party === party && row.item === to)
    if (existing) existing.quantity = Math.min(999, existing.quantity + line.quantity)
    else next.push({ ...line, item: to })
  }
  return next
}

function renamedSlipName(name: string, party: string, from: string, to: string) {
  const prefix = `${party} · `
  if (!name.startsWith(prefix) || name.slice(prefix.length) !== from) return name
  return `${prefix}${to}`
}

export async function readPrintenItemOrder() {
  const [local, remote] = await Promise.all([readItemOrder(ORDER_FILE, readFile), readRemoteItemOrder()])
  if (!local) return remote?.order ?? []
  if (!remote) return local.order
  return remote.updatedAt > local.updatedAt ? remote.order : local.order
}

export async function writePrintenItemOrder(order: string[]) {
  const store = { updatedAt: new Date().toISOString(), order: cleanItemOrder(order) }
  const body = `${JSON.stringify(store, null, 2)}\n`
  let local = false
  try {
    await mkdir(path.dirname(ORDER_FILE), { recursive: true })
    await writeFile(ORDER_FILE, body)
    local = true
  } catch {
    local = false
  }
  const remote = await writeDataText(ORDER_OBJECT, body)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}

async function readRemoteItemOrder() {
  try {
    const text = await readStoredText(ORDER_OBJECT)
    return text ? parseItemOrder(JSON.parse(text)) : null
  } catch {
    return null
  }
}

async function readItemOrder(file: string, read: typeof readFile) {
  try {
    return parseItemOrder(JSON.parse(await read(file, "utf8")))
  } catch {
    return null
  }
}

function cleanItemOrder(order: string[]) {
  return parseItemOrder({ updatedAt: "", order })?.order ?? []
}

function parseItemOrder(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as { updatedAt?: unknown; order?: unknown }
  if (typeof record.updatedAt !== "string" || !Array.isArray(record.order)) return null
  const seen = new Set<string>()
  const order: string[] = []
  for (const entry of record.order) {
    if (typeof entry !== "string" || seen.has(entry)) continue
    const mark = entry.indexOf("\u0000")
    if (mark < 1 || mark > 40) continue
    const party = entry.slice(0, mark)
    const item = entry.slice(mark + 1)
    if (!PARTIES.includes(party) || item.length < 1 || item.length > 160) continue
    seen.add(entry)
    order.push(entry)
  }
  return { updatedAt: record.updatedAt, order }
}

const OBJECT = "printen-day-orders.json"
const FILE = localDataPath("printen-day-orders.json")

export type PrintenDayLine = {
  party: string
  item: string
  quantity: number
}

export type PrintenSlipVersion = {
  at: string
  lines: Array<{ name: string; quantity: number }>
}

type DayOrder = {
  day: string
  lines: PrintenDayLine[]
  updatedAt: string
  versions: PrintenSlipVersion[]
}

export function printenSlipLineName(party: string, item: string) {
  return `${party} · ${item}`
}

export function printenLinesKnownAt(
  order: { lines: PrintenDayLine[]; updatedAt: string; versions: PrintenSlipVersion[] } | null,
  known: (at: string) => boolean,
) {
  if (!order) return []
  const versions =
    order.versions.length > 0
      ? order.versions
      : [
          {
            at: order.updatedAt,
            lines: order.lines.map((line) => ({
              name: printenSlipLineName(line.party, line.item),
              quantity: line.quantity,
            })),
          },
        ]
  return slipLines(versions.filter((version) => known(version.at)).at(-1)?.lines ?? [])
}

export function printenLinesLatest(
  order: { lines: PrintenDayLine[]; updatedAt: string; versions: PrintenSlipVersion[] } | null,
) {
  if (!order) return []
  if (order.versions.length === 0) return order.lines.filter((line) => line.quantity > 0)
  return slipLines(order.versions.at(-1)?.lines ?? [])
}

function slipLines(lines: PrintenSlipVersion["lines"]) {
  return lines.flatMap((line) => {
    const mark = line.name.indexOf(" · ")
    if (mark < 1 || line.quantity <= 0) return []
    const party = line.name.slice(0, mark)
    const item = line.name.slice(mark + 3)
    if (!item) return []
    return [{ party, item, quantity: line.quantity }]
  })
}

type Store = {
  updatedAt: string
  days: DayOrder[]
}

export async function listPrintenOrderDays() {
  const store = await readStore()
  return (store?.days ?? []).filter((day) => day.lines.some((line) => line.quantity > 0)).map((day) => day.day)
}

export async function readPrintenDayOrder(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const store = await readStore()
  return store?.days.find((entry) => entry.day === day) ?? null
}

export async function savePrintenDayOrder(day: string, lines: PrintenDayLine[]) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const store = (await readStore()) ?? { updatedAt: "", days: [] }
  const updatedAt = new Date().toISOString()
  const previous = store.days.find((entry) => entry.day === day)
  const named = lines.map((line) => ({ name: printenSlipLineName(line.party, line.item), quantity: line.quantity }))
  const versions = slipVersions(previous, named, updatedAt)
  const days = store.days.filter((entry) => entry.day !== day)
  days.push({ day, lines, updatedAt, versions })
  const saved = await writeStore({ updatedAt, days })
  return saved ? versions : null
}

function slipVersions(previous: DayOrder | undefined, named: PrintenSlipVersion["lines"], at: string) {
  const versions = previous?.versions.slice() ?? []
  if (versions.length === 0 && previous && previous.lines.length > 0) {
    versions.push({
      at: previous.updatedAt,
      lines: previous.lines.map((line) => ({
        name: printenSlipLineName(line.party, line.item),
        quantity: line.quantity,
      })),
    })
  }
  const last = versions.at(-1)
  if (last && sameSlip(last.lines, named)) return versions
  versions.push({ at, lines: named })
  return versions
}

function sameSlip(left: PrintenSlipVersion["lines"], right: PrintenSlipVersion["lines"]) {
  if (left.length !== right.length) return false
  return left.every((line, index) => line.name === right[index]?.name && line.quantity === right[index]?.quantity)
}

async function readStore(): Promise<Store | null> {
  const [local, remote] = await Promise.all([readLocal(), readRemote()])
  if (!local) return remote
  if (!remote) return local
  return remote.updatedAt > local.updatedAt ? remote : local
}

async function readLocal(): Promise<Store | null> {
  try {
    return parseStore(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return null
  }
}

async function readRemote(): Promise<Store | null> {
  try {
    const text = await readStoredText(OBJECT)
    return text ? parseStore(JSON.parse(text)) : null
  } catch {
    return null
  }
}

async function writeStore(store: Store) {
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

function parseVersions(value: unknown): PrintenSlipVersion[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const version = item as Partial<PrintenSlipVersion>
    if (typeof version.at !== "string" || !Array.isArray(version.lines)) return []
    const lines = version.lines.flatMap((line) => {
      if (!line || typeof line !== "object") return []
      const row = line as Partial<PrintenSlipVersion["lines"][number]>
      if (typeof row.name !== "string" || typeof row.quantity !== "number") return []
      if (!Number.isInteger(row.quantity) || row.quantity < 0 || row.quantity > 999) return []
      return [{ name: row.name, quantity: row.quantity }]
    })
    return [{ at: version.at, lines }]
  })
}

function parseStore(value: unknown): Store | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as { updatedAt?: unknown; days?: unknown }
  if (typeof record.updatedAt !== "string" || !Array.isArray(record.days)) return null
  const days = record.days.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const day = item as Partial<DayOrder>
    if (typeof day.day !== "string" || typeof day.updatedAt !== "string" || !Array.isArray(day.lines)) return []
    const lines = day.lines.flatMap((line) => {
      if (!line || typeof line !== "object") return []
      const row = line as Partial<PrintenDayLine>
      if (typeof row.party !== "string" || typeof row.item !== "string" || typeof row.quantity !== "number") return []
      if (!Number.isInteger(row.quantity) || row.quantity < 0 || row.quantity > 999) return []
      return [{ party: row.party, item: row.item, quantity: row.quantity }]
    })
    return [{ day: day.day, lines, updatedAt: day.updatedAt, versions: parseVersions(day.versions) }]
  })
  return { updatedAt: record.updatedAt, days }
}
