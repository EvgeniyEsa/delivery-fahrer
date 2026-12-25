export type FinanceKind = "purchase" | "sale" | "expense" | "count"

export type FinanceEntry = {
  kind: FinanceKind
  sort: string
  party: string
  amount: number
  quantity?: number | null
  unitPrice?: number | null
}

export type FinancePeriod = {
  from: string
  to: string
}

export type FinanceLine = {
  category: string
  net: number
  vat: number
}

export type FinanceReport = {
  revenues: FinanceLine[]
  revenue7: number
  revenue19: number
  revenueVat7: number
  revenueVat19: number
  revenueNet: number
  expenses: FinanceLine[]
  expenseNet: number
  inputVat: number
  profit: number
  vatPayable: number
  vatSurplus: number
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

export const FINANCE_LABELS = {
  title: "Finanzbericht",
  year: "Jahr",
  total: "Gesamt",
  broetli: "Brötli",
  printen: "Printen",
  garten: "Gartenarbeit",
  income: "EÜR — Betriebseinnahmen",
  expenses: "EÜR — Betriebsausgaben",
  category: "Kategorie",
  amount: "Betrag (€)",
  sum: "Summe",
  profitSheet: "Gewinn — EÜR / Anlage G",
  profit: "Gewinn",
  vat: "Umsatzsteuererklärung",
  rate7: "7 %",
  rate19: "19 %",
  kz86: "Kz 86 Bemessungsgrundlage",
  tax7: "Steuer 7 %",
  kz81: "Kz 81 Bemessungsgrundlage",
  tax19: "Steuer 19 %",
  kz66: "Kz 66 Vorsteuer",
  payable: "Verbleibende Umsatzsteuer",
  surplus: "Verbleibender Überschuss",
} as const

const CATEGORY_DE: Record<string, string> = {
  "Комиссия Amazon": "Amazon-Gebühren",
  "Реклама Amazon": "Amazon-Werbung",
  FBA: "Amazon-FBA",
  "Лицензия": "Lizenz",
  "Софт": "Software",
  "Прочее": "Sonstige",
}

export function germanParty(party: string) {
  const trimmed = party.trim()
  return CATEGORY_DE[trimmed] ?? trimmed
}

export const FINANCE_YEARS = [2023, 2024, 2025, 2026] as const
export const FINANCE_DEFAULT_YEAR = 2026
export const FINANCE_YEAR_COOKIE = "finance-year"

export function periodYear(year: number): FinancePeriod {
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

export function selectedFinanceYear(value: string | undefined) {
  const year = Number(value)
  return (FINANCE_YEARS as readonly number[]).includes(year) ? year : FINANCE_DEFAULT_YEAR
}

export function rememberedFinanceYear(value: string | undefined, stored: string | undefined) {
  const year = Number(value)
  if ((FINANCE_YEARS as readonly number[]).includes(year)) return year
  void stored
  return FINANCE_DEFAULT_YEAR
}

export function financeYearCookie(year: number) {
  return `${FINANCE_YEAR_COOKIE}=${year}; Path=/; Max-Age=31536000; SameSite=Lax`
}

export const AMAZON_BOOK_PARTY = "Amazon"

export function amazonFinanceBooks(input: {
  receipts: readonly { date: string; category: string; gross: number; seller?: string }[]
  invoices: readonly { source: string; periodTo?: string; issuedOn?: string; lines: readonly { name?: string; amount?: number | null }[] }[]
}) {
  const lieferung: FinanceEntry[] = []
  const printen: FinanceEntry[] = []
  const put = (column: "lieferung" | "printen", sort: string, amount: number) => {
    if (!DAY.test(sort) || !Number.isFinite(amount) || amount === 0) return
    const entry: FinanceEntry = { kind: "sale", sort, party: AMAZON_BOOK_PARTY, amount }
    ;(column === "lieferung" ? lieferung : printen).push(entry)
  }
  for (const receipt of input.receipts) {
    if (receipt.category !== "amazon_sale") continue
    put(amazonGoodsColumn(receipt.seller ?? ""), receipt.date, receipt.gross)
  }
  for (const invoice of input.invoices) {
    if (invoice.source !== "amazon") continue
    const sort = DAY.test(invoice.periodTo ?? "") ? invoice.periodTo ?? "" : DAY.test(invoice.issuedOn ?? "") ? invoice.issuedOn ?? "" : ""
    const goods = invoice.lines.filter((line) => !amazonShippingName(line.name ?? ""))
    const shipping = invoice.lines.filter((line) => amazonShippingName(line.name ?? ""))
    const goodsGross = goods.reduce((sum, line) => sum + (line.amount ?? 0), 0)
    for (const line of goods) put(amazonGoodsColumn(line.name ?? ""), sort, line.amount ?? 0)
    const shippingGross = shipping.reduce((sum, line) => sum + (line.amount ?? 0), 0)
    if (!shippingGross || !goodsGross) {
      put(goods.some((line) => amazonGoodsColumn(line.name ?? "") === "lieferung") ? "lieferung" : "printen", sort, shippingGross)
      continue
    }
    let assigned = 0
    const columns = ["lieferung", "printen"] as const
    columns.forEach((column, index) => {
      const share = goods.filter((line) => amazonGoodsColumn(line.name ?? "") === column).reduce((sum, line) => sum + (line.amount ?? 0), 0)
      if (!share) return
      const amount = index === columns.length - 1 ? roundMoney(shippingGross - assigned) : roundMoney(shippingGross * share / goodsGross)
      assigned = roundMoney(assigned + amount)
      put(column, sort, amount)
    })
  }
  return { lieferung, printen }
}

function amazonGoodsColumn(text: string) {
  const folded = text.toLowerCase().replaceAll("ö", "o").replaceAll("ä", "a").replaceAll("ü", "u").replaceAll("ß", "ss")
  const broetli = /brotchen|broetli|croissant|baguette/.test(folded)
  const printen = /printen|lebkuchen|spekulatius|kockartz/.test(folded)
  return broetli && !printen ? "lieferung" : "printen"
}

function amazonShippingName(name: string) {
  return /\b(versand|shipping|porto)\b/i.test(name)
}

export function financeReport(entries: readonly FinanceEntry[], period: FinancePeriod): FinanceReport {
  const sales = new Map<string, number>()
  const expenses = new Map<string, number>()
  for (const entry of entries) {
    if (!DAY.test(entry.sort) || !DAY.test(period.from) || !DAY.test(period.to)) continue
    if (entry.sort < period.from || entry.sort > period.to) continue
    const gross = entryMoney(entry)
    if (!gross) continue
    const party = germanParty(entry.party)
    if (entry.kind === "sale") addGross(sales, party || "Verkauf", gross)
    if (entry.kind === "purchase") addGross(expenses, `Wareneinkauf ${party || "Bäckerei"}`, gross)
    if (entry.kind === "expense") addGross(expenses, party || "Sonstige", gross)
  }
  const revenues = linesFrom(sales, () => 7)
  const expenseRows = linesFrom(expenses, rateOfCategory)
  const revenue7 = roundMoney(revenues.reduce((sum, line) => sum + line.net, 0))
  const revenueVat7 = roundMoney(revenues.reduce((sum, line) => sum + line.vat, 0))
  const expenseNet = roundMoney(expenseRows.reduce((sum, line) => sum + line.net, 0))
  const inputVat = roundMoney(expenseRows.reduce((sum, line) => sum + line.vat, 0))
  const balance = roundMoney(revenueVat7 - inputVat)
  return {
    revenues,
    revenue7,
    revenue19: 0,
    revenueVat7,
    revenueVat19: 0,
    revenueNet: revenue7,
    expenses: expenseRows,
    expenseNet,
    inputVat,
    profit: roundMoney(revenue7 - expenseNet),
    vatPayable: balance > 0 ? balance : 0,
    vatSurplus: balance < 0 ? roundMoney(-balance) : 0,
  }
}

export function matchedAuszugExpenseEntries(
  lines: readonly {
    date: string
    signed: number
    status?: string
    private?: boolean
    investment?: boolean
    counterparty?: string
    purpose?: string
  }[],
  existing: readonly FinanceEntry[],
  period: FinancePeriod,
) {
  const taken = new Set(
    existing
      .filter((entry) => entry.kind === "expense" || entry.kind === "purchase")
      .map((entry) => `${entry.sort}|${roundMoney(entry.amount)}`),
  )
  const entries: FinanceEntry[] = []
  for (const line of lines) {
    if (line.status !== "matched" || !(line.signed < 0) || line.private === true || line.investment === true) continue
    if (!financeDateInPeriodSafe(line.date, period)) continue
    const amount = roundMoney(Math.abs(line.signed))
    const key = `${line.date}|${amount}`
    if (!(amount > 0) || taken.has(key)) continue
    taken.add(key)
    entries.push({
      kind: "expense",
      sort: line.date,
      party: (line.counterparty || line.purpose || "Sonstige").trim(),
      amount,
    })
  }
  return entries
}

function financeDateInPeriodSafe(date: string, period: FinancePeriod) {
  return date >= period.from && date <= period.to
}

export function combinedFinance(parts: readonly FinanceReport[]): FinanceReport {
  const revenues = mergeLines(parts.flatMap((part) => part.revenues))
  const expenses = mergeLines(parts.flatMap((part) => part.expenses))
  const revenue7 = roundMoney(revenues.reduce((sum, line) => sum + line.net, 0))
  const revenueVat7 = roundMoney(revenues.reduce((sum, line) => sum + line.vat, 0))
  const expenseNet = roundMoney(expenses.reduce((sum, line) => sum + line.net, 0))
  const inputVat = roundMoney(expenses.reduce((sum, line) => sum + line.vat, 0))
  const balance = roundMoney(revenueVat7 - inputVat)
  return {
    revenues,
    revenue7,
    revenue19: 0,
    revenueVat7,
    revenueVat19: 0,
    revenueNet: revenue7,
    expenses,
    expenseNet,
    inputVat,
    profit: roundMoney(revenue7 - expenseNet),
    vatPayable: balance > 0 ? balance : 0,
    vatSurplus: balance < 0 ? roundMoney(-balance) : 0,
  }
}

function entryMoney(entry: FinanceEntry) {
  if (!Number.isFinite(entry.amount) || entry.amount === 0) return 0
  return entry.amount
}

type VatRate = 0 | 7 | 19

function rateOfCategory(category: string): VatRate {
  if (category.startsWith("Löhne") || category === "Gartenlohn") return 0
  return category.startsWith("Wareneinkauf") ? 7 : 19
}

function linesFrom(groups: Map<string, number>, rateFor: (category: string) => VatRate): FinanceLine[] {
  return [...groups.entries()]
    .map(([category, gross]) => ({ category, gross }))
    .sort((left, right) => right.gross - left.gross || left.category.localeCompare(right.category, "de"))
    .map((row) => {
      const net = netOf(row.gross, rateFor(row.category))
      return { category: row.category, net, vat: roundMoney(row.gross - net) }
    })
}

function mergeLines(lines: readonly FinanceLine[]) {
  const groups = new Map<string, FinanceLine>()
  for (const line of lines) {
    const current = groups.get(line.category) ?? { category: line.category, net: 0, vat: 0 }
    groups.set(line.category, {
      category: line.category,
      net: roundMoney(current.net + line.net),
      vat: roundMoney(current.vat + line.vat),
    })
  }
  return [...groups.values()].sort(
    (left, right) => right.net + right.vat - (left.net + left.vat) || left.category.localeCompare(right.category, "de"),
  )
}

function addGross(groups: Map<string, number>, category: string, amount: number) {
  groups.set(category, (groups.get(category) ?? 0) + amount)
}

function netOf(gross: number, rate: VatRate) {
  if (rate === 0) return roundMoney(gross)
  return roundMoney((gross * 100) / (100 + rate))
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
