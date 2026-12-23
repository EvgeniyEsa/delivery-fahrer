export const VAT_RATE = 0.07

export type InvoiceLine = {
  name: string
  quantity: number
  unitNet: number | null
  tax: number | null
  amount: number | null
  discountPercent?: number | null
}

export type Invoice = {
  id: string
  number: string
  issuedOn: string
  dueOn: string
  periodFrom: string
  periodTo: string
  periodLabel: string
  customerName: string
  customerLines: string[]
  accountName?: string
  subscriberId?: string
  lines: InvoiceLine[]
  comment: string
  source: "example" | "subscription" | "amazon"
  taxMode: "separate" | "included"
  segment?: "b2c" | "b2b"
  sentAt?: string | null
  sentTo?: string
  paid?: boolean
}

export type InvoiceDraftLine = {
  key: string
  name: string
  quantity: number
  gross: string
  note: string
}

export type InvoiceDraft = {
  clientKey: string
  from: string
  to: string
  customerName: string
  customerLines: string[]
  accountName?: string
  subscriberId?: string
  issuedOn: string
  dueOn: string
  periodFrom: string
  periodTo: string
  periodLabel: string
  deliveryDays?: string[]
  lines: InvoiceDraftLine[]
  warnings: string[]
  discountPercent: number
  segment: "b2c" | "b2b"
}

export function roundMoney(value: number, digits = 2) {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}

export function formatEuro(value: number, digits = 2) {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

export function formatInvoiceDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number)
  if (!year || !month || !day) return iso
  return new Intl.DateTimeFormat("de-DE", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

export function invoiceDraftPeriod(
  segment: "b2b" | "b2c",
  from: string,
  to: string,
  deliveryDays: string[],
) {
  if (segment === "b2c" && from.slice(0, 7) === to.slice(0, 7)) {
    const [year, month] = from.split("-")
    const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
    return {
      periodFrom: `${year}-${month}-01`,
      periodTo: `${year}-${month}-${String(last).padStart(2, "0")}`,
    }
  }
  if (segment === "b2c") return { periodFrom: from, periodTo: to }
  const days = [...deliveryDays].sort()
  return { periodFrom: days[0] ?? from, periodTo: days[days.length - 1] ?? to }
}

export function invoiceCoversPeriod(
  invoice: { periodFrom: string; periodTo: string },
  period: { from: string; to: string },
) {
  return invoice.periodFrom <= period.from && invoice.periodTo >= period.to
}

export function storedInvoiceDraftFits(
  draft: {
    clientKey: string
    from: string
    to: string
    periodFrom: string
    periodTo: string
    segment: "b2c" | "b2b"
  },
  chosen: { clientKey: string; from: string; to: string },
) {
  if (draft.clientKey !== chosen.clientKey) return false
  if (draft.from !== chosen.from || draft.to !== chosen.to) return false
  if (draft.segment === "b2c" && chosen.from.slice(0, 7) !== chosen.to.slice(0, 7)) {
    return draft.periodFrom === chosen.from && draft.periodTo === chosen.to
  }
  return true
}

export function formatPeriod(from: string, to: string) {
  if (from === to) return formatShort(to, true)
  const [fromYear, fromMonth, fromDay] = from.split("-")
  const [toYear] = to.split("-")
  if (fromYear === toYear) return `${fromDay}.${fromMonth}. - ${formatShort(to, true)}`
  return `${formatShort(from, true)} - ${formatShort(to, true)}`
}

export function invoiceNumber(year: number, serial: number) {
  const suffix = String(year).slice(-2).padStart(2, "0")
  return `R${suffix}-${String(serial).padStart(4, "0")}`
}

export function parseManualInvoiceNumber(
  raw: string,
  year: number,
): { ok: true; number: string; serial: number } | { ok: false; error: string } {
  const text = raw.trim().toUpperCase().replaceAll(" ", "")
  if (!text) return { ok: false, error: "Укажите номер счёта." }
  const suffix = String(year).slice(-2).padStart(2, "0")
  const full = /^R(\d{2})-(\d{1,4})$/.exec(text)
  const plain = /^(\d{1,4})$/.exec(text)
  let serial = 0
  if (full) {
    if (full[1] !== suffix) return { ok: false, error: `Номер должен быть за ${year} год.` }
    serial = Number(full[2])
  } else if (plain) {
    serial = Number(plain[1])
  } else {
    return { ok: false, error: "Номер пишите как R26-1824." }
  }
  if (!Number.isInteger(serial) || serial < 1) return { ok: false, error: "Укажите номер счёта." }
  return { ok: true, number: invoiceNumber(year, serial), serial }
}

export function firstInvoiceSerial(year: number) {
  if (year === 2026) return 1765
  return 1
}

const HUBSPOT_LAST_SERIAL_2026 = 1798
const GAP_LAST_SERIAL_2026 = 1887

export function nextInvoiceSerial(year: number, sequence: Record<number, number>, numbers: string[]) {
  const used = new Set<number>()
  let highest = 0
  for (const number of numbers) {
    const match = /^R(\d+)-(\d+)$/.exec(number)
    if (!match?.[1] || !match[2]) continue
    const serial = Number(match[2])
    if (year === 2026) {
      used.add(serial)
      highest = Math.max(highest, serial)
      continue
    }
    const invoiceYear = 2000 + Number(match[1])
    if (invoiceYear !== year) continue
    used.add(serial)
    highest = Math.max(highest, serial)
  }
  if (year === 2026) {
    for (let serial = HUBSPOT_LAST_SERIAL_2026 + 1; serial <= GAP_LAST_SERIAL_2026; serial += 1) {
      if (!used.has(serial)) return serial
    }
    let serial = Math.max(sequence[year] ?? 0, highest + 1, GAP_LAST_SERIAL_2026 + 1)
    while (used.has(serial)) serial += 1
    return serial
  }
  let serial = Math.max(sequence[year] ?? 0, firstInvoiceSerial(year), highest + 1)
  while (used.has(serial)) serial += 1
  return serial
}

export function closedBillingPeriods(segment: "b2b" | "b2c", today: string, start = "2026-11-01") {
  const periods: Array<{ from: string; to: string }> = []
  let cursor = start
  while (cursor < today && periods.length < 36) {
    const [year, month] = cursor.split("-")
    const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
    const from = segment === "b2c" || Number(cursor.slice(8)) <= 15 ? `${year}-${month}-01` : `${year}-${month}-16`
    const endDay = segment === "b2c" || from.endsWith("-16") ? last : 15
    const to = `${year}-${month}-${String(endDay).padStart(2, "0")}`
    if (to < today) periods.push({ from: segment === "b2c" ? `${year}-${month}-01` : from, to })
    cursor = addDays(to, 1)
  }
  return periods
}

export function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number)
  if (!year || !month || !day) return iso
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function addWorkingDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number)
  if (!year || !month || !day || days < 1) return iso
  const date = new Date(Date.UTC(year, month - 1, day))
  let left = days
  while (left > 0) {
    date.setUTCDate(date.getUTCDate() + 1)
    const weekday = date.getUTCDay()
    if (weekday !== 0 && weekday !== 6) left -= 1
  }
  return date.toISOString().slice(0, 10)
}

export function parseGross(value: string) {
  const cleaned = value.trim().replaceAll("€", "").replaceAll(" ", "").replace(",", ".")
  if (!cleaned) return null
  const price = Number(cleaned)
  if (!Number.isFinite(price) || price < 0) return null
  return roundMoney(price)
}

export function formatGrossInput(value: number) {
  return value.toFixed(2).replace(".", ",")
}

export function parsePercent(value: string) {
  const cleaned = value.trim().replaceAll("%", "").replaceAll(" ", "").replace(",", ".")
  if (!cleaned) return 0
  const percent = Number(cleaned)
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null
  return percent
}

export function formatDiscountNote(percent: number) {
  const text = Number.isInteger(percent) ? String(percent) : String(percent).replace(".", ",")
  return `nach ${text}% Rabatt`
}

export function lineFromGross(
  name: string,
  quantity: number,
  gross: number,
  discountPercent = 0,
): InvoiceLine {
  const percent = discountPercent > 0 && discountPercent <= 100 ? discountPercent : 0
  const full = roundMoney(quantity * gross)
  const amount = percent === 0 ? full : roundMoney(full - roundMoney((full * percent) / 100))
  return {
    name,
    quantity,
    unitNet: gross,
    tax: null,
    amount,
    discountPercent: percent > 0 ? percent : null,
  }
}

export function invoiceLineFromDraft(
  line: { key: string; name: string; quantity: number },
  gross: number,
  discountPercent: number,
) {
  return lineFromGross(line.name, line.quantity, gross, line.key === "versand" ? 0 : discountPercent)
}

export function invoiceTotals(lines: InvoiceLine[]) {
  const total = roundMoney(lines.reduce((sum, line) => sum + (line.amount ?? 0), 0))
  return { net: total, tax: 0, total }
}

function formatShort(iso: string, withYear: boolean) {
  const [year, month, day] = iso.split("-")
  if (!year || !month || !day) return iso
  return withYear ? `${day}.${month}.${year}` : `${day}.${month}.`
}
