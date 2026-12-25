import type { FinanceColumnId } from "./finance-expand.ts"

export type AmazonSettlementReport = {
  settlementId: string
  periodFrom: string
  periodTo: string
  payoutDate: string
  payoutAmount: number
  commission: number
  ads: number
  fba: number
  currency: string
  column: FinanceColumnId | null
}

export function isAmazonSettlementReport(bytes: Uint8Array) {
  if (bytes.byteLength < 24) return false
  const text = decodeSettlement(bytes)
  return parseAmazonSettlementReport(text) != null
}

export function decodeSettlement(bytes: Uint8Array) {
  const utf8 = new TextDecoder("utf-8").decode(bytes)
  return utf8.charCodeAt(0) === 0xfeff ? utf8.slice(1) : utf8
}

export function parseAmazonSettlementReport(text: string): AmazonSettlementReport | null {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  if (/<SettlementReport[\s>]/.test(body) || /<MessageType>\s*SettlementReport\s*<\/MessageType>/.test(body)) {
    return parseXmlSettlement(body)
  }
  if (/^settlement-id\t/m.test(body) || body.startsWith("settlement-id\t")) {
    return parseTxtSettlement(body)
  }
  return null
}

export function amazonSettlementRows(report: AmazonSettlementReport) {
  const rows: Array<{
    date: string
    seller: string
    category: "payout" | "gebuehr" | "werbung" | "fba"
    gross: number
    invoiceNumber: string
  }> = [
    {
      date: report.payoutDate,
      seller: "Amazon Payments",
      category: "payout",
      gross: report.payoutAmount,
      invoiceNumber: settlementInvoice(report.settlementId, "PAY"),
    },
  ]
  if (report.commission > 0) {
    rows.push({
      date: report.payoutDate,
      seller: "Amazon",
      category: "gebuehr",
      gross: report.commission,
      invoiceNumber: settlementInvoice(report.settlementId, "FEE"),
    })
  }
  if (report.ads > 0) {
    rows.push({
      date: report.payoutDate,
      seller: "Amazon",
      category: "werbung",
      gross: report.ads,
      invoiceNumber: settlementInvoice(report.settlementId, "ADS"),
    })
  }
  if (report.fba > 0) {
    rows.push({
      date: report.payoutDate,
      seller: "Amazon",
      category: "fba",
      gross: report.fba,
      invoiceNumber: settlementInvoice(report.settlementId, "FBA"),
    })
  }
  return rows
}

export type AmazonSettlementMatch = {
  category: "payout" | "gebuehr" | "werbung" | "fba"
  gross: number
  date: string
  label: string
  lineId: string
  matched: boolean
  note: string
}

export function matchAmazonSettlementAuszug(
  rows: ReturnType<typeof amazonSettlementRows>,
  lines: ReadonlyArray<{ id: string; date: string; amount?: number; signed: number; column?: string }>,
  column: FinanceColumnId,
) {
  const used = new Set<string>()
  return rows.map((row) => {
    const label = settlementLabel(row.category)
    const hits = lines.filter((line) => {
      if (used.has(line.id)) return false
      if ((line.column || "") !== column) return false
      if (line.date !== row.date) return false
      const amount = Math.abs(line.amount ?? line.signed)
      return Math.abs(amount - row.gross) < 0.001
    })
    const hit = hits[0]
    if (!hit) {
      return {
        category: row.category,
        gross: row.gross,
        date: row.date,
        label,
        lineId: "",
        matched: false,
        note: `${label} ${moneyText(row.gross)} от ${dottedDay(row.date)}: в Auszug нет такой проводки`,
      }
    }
    used.add(hit.id)
    return {
      category: row.category,
      gross: row.gross,
      date: row.date,
      label,
      lineId: hit.id,
      matched: true,
      note: `${label} ${moneyText(row.gross)} совпадает с проводкой ${dottedDay(hit.date)}`,
    }
  })
}

function settlementLabel(category: AmazonSettlementMatch["category"]) {
  if (category === "payout") return "Выплата"
  if (category === "gebuehr") return "Комиссия"
  if (category === "werbung") return "Реклама"
  return "Сбор"
}

function moneyText(value: number) {
  return `${value.toFixed(2).replace(".", ",")} €`
}

function dottedDay(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value
}

export function amazonSettlementExpenseBooks(
  receipts: readonly {
    date: string
    category: string
    gross: number
    column?: string
    invoiceNumber?: string
    fileName?: string
  }[],
  existing: readonly { kind: string; sort: string; party: string; amount: number }[] = [],
) {
  const taken = new Set(
    existing
      .filter((entry) => entry.kind === "expense")
      .map((entry) => `${entry.sort}|${entry.party}|${roundMoney(entry.amount)}`),
  )
  const books: Array<{ kind: "expense"; sort: string; party: string; amount: number; invoiceNumber: string; fileName: string }> = []
  for (const receipt of receipts) {
    if (receipt.column && receipt.column !== "printen") continue
    const invoiceNumber = receipt.invoiceNumber ?? ""
    if (!settlementExpenseReceipt(receipt)) continue
    const party = settlementExpenseParty(receipt.category)
    if (!party || !(receipt.gross > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(receipt.date)) continue
    const amount = roundMoney(receipt.gross)
    const key = `${receipt.date}|${party}|${amount}`
    if (taken.has(key)) continue
    taken.add(key)
    books.push({
      kind: "expense",
      sort: receipt.date,
      party,
      amount,
      invoiceNumber,
      fileName: receipt.fileName ?? "",
    })
  }
  return books
}

export function amazonSettlementPayoutBooks(
  receipts: readonly {
    date: string
    category: string
    gross: number
    column?: string
    invoiceNumber?: string
    fileName?: string
  }[],
) {
  return receipts.flatMap((receipt) => {
    if (receipt.column && receipt.column !== "printen") return []
    if (receipt.category !== "payout" || !(receipt.gross > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(receipt.date)) return []
    if (!(receipt.invoiceNumber ?? "").startsWith("AMZSET-") && !/\.xml$|\.txt$/i.test(receipt.fileName ?? "")) return []
    return [{
      kind: "payout" as const,
      sort: receipt.date,
      party: "Выплата Amazon",
      amount: roundMoney(receipt.gross),
      invoiceNumber: receipt.invoiceNumber ?? "",
      fileName: receipt.fileName ?? "",
    }]
  })
}

export function settlementExpenseBooked(receipt: { category: string; invoiceNumber?: string; fileName?: string }) {
  return settlementExpenseReceipt(receipt)
}

export type AmazonSettlementAuszugLine = {
  id: string
  date: string
  amount: number
  signed: number
  direction: "in" | "out"
  counterparty: string
  purpose: string
  printenExpense?: boolean
  column: "printen"
  bankLabel: "Amazon"
}

export function withAmazonSettlementAuszugLines<T extends { id: string; date: string; signed: number; column?: string }>(
  lines: readonly T[],
  receipts: readonly {
    date: string
    category: string
    gross: number
    column?: string
    invoiceNumber?: string
    fileName?: string
  }[],
) {
  const next: Array<T | AmazonSettlementAuszugLine> = [...lines]
  for (const receipt of receipts) {
    if (receipt.column && receipt.column !== "printen") continue
    if (!(receipt.gross > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(receipt.date)) continue
    if (receipt.category === "payout") {
      if (!(receipt.invoiceNumber ?? "").startsWith("AMZSET-") && !/\.xml$|\.txt$/i.test(receipt.fileName ?? "")) continue
      const amount = roundMoney(receipt.gross)
      if (next.some((line) => line.date === receipt.date && Math.abs(line.signed - amount) < 0.001 && (line.column || "printen") === "printen")) continue
      next.push(settlementAuszugLine(receipt, amount, "in", "Amazon Payments", "Auszahlung"))
      continue
    }
    if (!settlementExpenseReceipt(receipt)) continue
    const amount = roundMoney(receipt.gross)
    if (next.some((line) => line.date === receipt.date && Math.abs(line.signed + amount) < 0.001 && (line.column || "") === "printen")) continue
    next.push(settlementAuszugLine(receipt, amount, "out", "Amazon", settlementAuszugPurpose(receipt.category)))
  }
  return next
}

function settlementAuszugLine(
  receipt: { date: string; invoiceNumber?: string; fileName?: string; category: string },
  amount: number,
  direction: "in" | "out",
  counterparty: string,
  purpose: string,
): AmazonSettlementAuszugLine {
  const key = (receipt.invoiceNumber || `${receipt.date}-${receipt.category}-${amount}`).replace(/[^A-Za-z0-9._-]/g, "")
  return {
    id: `printen-amzset-${key}`,
    date: receipt.date,
    amount,
    signed: direction === "in" ? amount : -amount,
    direction,
    counterparty,
    purpose,
    printenExpense: direction === "out" ? true : undefined,
    column: "printen",
    bankLabel: "Amazon",
  }
}

function settlementAuszugPurpose(category: string) {
  if (category === "gebuehr") return "Amazon Gebühren"
  if (category === "werbung") return "Amazon Werbung"
  return "Amazon FBA"
}

function settlementExpenseReceipt(receipt: { category: string; invoiceNumber?: string; fileName?: string }) {
  if (!settlementExpenseParty(receipt.category)) return false
  if ((receipt.invoiceNumber ?? "").startsWith("AMZSET-")) return true
  return /\.xml$|\.txt$/i.test(receipt.fileName ?? "")
}

function settlementExpenseParty(category: string) {
  if (category === "gebuehr") return "Комиссия Amazon"
  if (category === "werbung") return "Реклама Amazon"
  if (category === "fba") return "FBA"
  return ""
}

export function amazonSettlementColumn(text: string): FinanceColumnId | null {
  const folded = fold(text)
  const printen = /printen|lebkuchen|spekulatius|kockartz/.test(folded)
  const broetli = /brotchen|broetli|croissant|baguette/.test(folded)
  const garten = /garten|gartenarbeit/.test(folded)
  const hits = [printen, broetli, garten].filter(Boolean).length
  if (hits !== 1) return null
  if (printen) return "printen"
  if (broetli) return "lieferung"
  return "garten"
}

function parseTxtSettlement(text: string): AmazonSettlementReport | null {
  const lines = text.split(/\r?\n/).filter((line) => line.trim())
  const header = lines[0]?.split("\t") ?? []
  const index = headerIndex(header)
  if (!index) return null
  const summary = lines[1]?.split("\t") ?? []
  const settlementId = cell(summary, index.id)
  const periodFrom = berlinDay(cell(summary, index.start))
  const periodTo = berlinDay(cell(summary, index.end))
  const payoutDate = berlinDay(cell(summary, index.deposit))
  const payoutAmount = money(cell(summary, index.total))
  const currency = cell(summary, index.currency) || "EUR"
  if (!settlementId || !periodFrom || !periodTo || !payoutDate || payoutAmount == null) return null
  let commission = 0
  let ads = 0
  let fba = 0
  const goods: string[] = []
  for (const line of lines.slice(2)) {
    const cols = line.split("\t")
    const amount = money(cell(cols, index.amount)) ?? 0
    const type = cell(cols, index.type)
    const amountType = cell(cols, index.amountType)
    const description = cell(cols, index.description)
    const sku = index.sku == null ? "" : cell(cols, index.sku)
    if (sku) goods.push(sku)
    if (amountType === "ItemFees") commission += amount
    else if (isAds(type, amountType, description)) ads += amount
    else if (isFba(type, amountType, description)) fba += amount
  }
  return {
    settlementId,
    periodFrom,
    periodTo,
    payoutDate,
    payoutAmount: Math.abs(payoutAmount),
    commission: roundMoney(Math.abs(commission)),
    ads: roundMoney(Math.abs(ads)),
    fba: roundMoney(Math.abs(fba)),
    currency,
    column: amazonSettlementColumn(goods.join(" ")),
  }
}

function parseXmlSettlement(text: string): AmazonSettlementReport | null {
  const settlementId = tag(text, "AmazonSettlementID")
  const periodFrom = berlinDay(tag(text, "StartDate"))
  const periodTo = berlinDay(tag(text, "EndDate"))
  const payoutDate = berlinDay(tag(text, "DepositDate"))
  const payoutAmount = money(tag(text, "TotalAmount"))
  const currency = text.match(/<TotalAmount[^>]*currency="([^"]+)"/)?.[1] || "EUR"
  if (!settlementId || !periodFrom || !periodTo || !payoutDate || payoutAmount == null) return null
  let commission = 0
  for (const block of text.matchAll(/<ItemFees>([\s\S]*?)<\/ItemFees>|<ItemFeeAdjustments>([\s\S]*?)<\/ItemFeeAdjustments>/g)) {
    const chunk = block[1] || block[2] || ""
    for (const amount of chunk.matchAll(/<Amount[^>]*>([^<]+)<\/Amount>/g)) {
      commission += money(amount[1] ?? "") ?? 0
    }
  }
  let ads = 0
  for (const block of text.matchAll(/<AdvertisingTransactionDetails>([\s\S]*?)<\/AdvertisingTransactionDetails>/g)) {
    ads += money(tag(block[1] ?? "", "TransactionAmount")) ?? 0
  }
  let fba = 0
  for (const block of text.matchAll(/<OtherTransaction>([\s\S]*?)<\/OtherTransaction>/g)) {
    const chunk = block[1] ?? ""
    const type = tag(chunk, "TransactionType")
    if (isFba(type, type, type)) fba += money(directAmount(chunk)) ?? 0
  }
  const goods = [...text.matchAll(/<SKU>([^<]*)<\/SKU>/g)].map((row) => row[1] ?? "").join(" ")
  return {
    settlementId,
    periodFrom,
    periodTo,
    payoutDate,
    payoutAmount: Math.abs(payoutAmount),
    commission: roundMoney(Math.abs(commission)),
    ads: roundMoney(Math.abs(ads)),
    fba: roundMoney(Math.abs(fba)),
    currency,
    column: amazonSettlementColumn(goods),
  }
}

function headerIndex(header: string[]) {
  const id = header.indexOf("settlement-id")
  const start = header.indexOf("settlement-start-date")
  const end = header.indexOf("settlement-end-date")
  const deposit = header.indexOf("deposit-date")
  const total = header.indexOf("total-amount")
  const currency = header.indexOf("currency")
  const type = header.indexOf("transaction-type")
  const amountType = header.indexOf("amount-type")
  const description = header.indexOf("amount-description")
  const amount = header.indexOf("amount")
  const sku = header.indexOf("sku")
  if ([id, start, end, deposit, total, type, amountType, amount].some((value) => value < 0)) return null
  return { id, start, end, deposit, total, currency, type, amountType, description, amount, sku: sku >= 0 ? sku : null }
}

function isAds(type: string, amountType: string, description: string) {
  return /advertis|werbe|cost of advertising/i.test(`${type} ${amountType} ${description}`)
}

function isFba(type: string, amountType: string, description: string) {
  return /fba|inbound|transport|fulfil+ment by amazon|versand durch amazon/i.test(`${type} ${amountType} ${description}`)
}

function berlinDay(value: string) {
  const text = value.trim()
  if (!text) return ""
  const dotted = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/)
  if (dotted) return `${dotted[3]}-${dotted[2]!.padStart(2, "0")}-${dotted[1]!.padStart(2, "0")}`
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(date)
}

function money(value: string) {
  let text = value.trim().replace(/\s/g, "").replace("€", "")
  if (!text) return null
  const negative = text.startsWith("-") || text.startsWith("(")
  text = text.replace(/^[-(]+/, "").replace(/[)]+$/, "")
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(text) || /^\d+,\d+$/.test(text)) text = text.replaceAll(".", "").replace(",", ".")
  else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(text)) text = text.replaceAll(",", "")
  const amount = Number(text)
  if (!Number.isFinite(amount)) return null
  const signed = Math.round(amount * 100) / 100
  return negative ? -Math.abs(signed) : signed
}

function settlementInvoice(settlementId: string, kind: string) {
  return `AMZSET-${settlementId}-${kind}`.slice(0, 40)
}

function tag(text: string, name: string) {
  return text.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`))?.[1]?.trim() ?? ""
}

function directAmount(block: string) {
  return block.match(/<Amount[^>]*>([^<]+)<\/Amount>/)?.[1] ?? ""
}

function cell(cols: string[], index: number) {
  return (cols[index] ?? "").trim()
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

function fold(value: string) {
  return value
    .toLowerCase()
    .replaceAll("ä", "a")
    .replaceAll("ö", "o")
    .replaceAll("ü", "u")
    .replaceAll("ß", "ss")
}
