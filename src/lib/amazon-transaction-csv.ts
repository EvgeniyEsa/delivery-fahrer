import type { ReceiptCategory } from "./receipt-sort.ts"

export type AmazonTransactionKind =
  | "subscription"
  | "fee"
  | "fba"
  | "ads"
  | "payout"
  | "card"
  | "sale"
  | "refund"
  | "other"

export type AmazonTransactionRow = {
  index: number
  date: string
  signed: number
  amount: number
  type: string
  description: string
  kind: AmazonTransactionKind
  category: ReceiptCategory
  expense: boolean
  seller: string
  invoiceNumber: string
  ledgerParty: "Комиссия Amazon" | "Реклама Amazon" | "FBA" | null
}

const HEADER_DATE = /^(datum|date)$/i
const HEADER_AMOUNT = /^(summe|summe \(eur\)|betrag|amount|total)$/i
const HEADER_TYPE = /^(transaktionstyp|typ|type|transaction type)$/i
const HEADER_DESCRIPTION = /^(produktdetails|beschreibung|description|details)$/i

export function isAmazonTransactionCsv(bytes: Uint8Array) {
  if (bytes.byteLength < 12) return false
  const text = decodeAmazonCsv(bytes)
  return amazonHeader(text) != null
}

export function decodeAmazonCsv(bytes: Uint8Array) {
  const utf8 = new TextDecoder("utf-8").decode(bytes)
  return utf8.charCodeAt(0) === 0xfeff ? utf8.slice(1) : utf8
}

export function parseAmazonTransactionCsv(text: string): AmazonTransactionRow[] {
  const table = parseCsv(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  const headerIndex = table.findIndex((row) => headerMap(row) != null)
  if (headerIndex < 0) return []
  const header = headerMap(table[headerIndex]!)
  if (!header) return []
  const rows: AmazonTransactionRow[] = []
  for (let index = headerIndex + 1; index < table.length; index += 1) {
    const cells = table[index]!
    if (cells.every((cell) => cell.trim() === "")) continue
    if (isTotalRow(cells, header)) continue
    const date = parseAmazonDate(cells[header.date] ?? "")
    const signed = parseAmazonAmount(cells[header.amount] ?? "")
    if (!date || signed == null) continue
    const type = (header.type == null ? "" : cells[header.type] ?? "").trim()
    const description = (header.description == null ? "" : cells[header.description] ?? "").trim()
    const kind = classifyAmazonTransaction(type, description, signed)
    const category = amazonTransactionCategory(kind, signed)
    const expense = amazonTransactionExpense(kind)
    rows.push({
      index: rows.length + 1,
      date,
      signed,
      amount: Math.abs(signed),
      type,
      description,
      kind,
      category,
      expense,
      seller: expense ? "Amazon" : "Datumsbereich",
      invoiceNumber: amazonInvoiceNumber(rows.length + 1, date, type, description, signed),
      ledgerParty: amazonLedgerParty(kind, signed),
    })
  }
  return rows
}

export function amazonTransactionRecords(text: string) {
  return parseAmazonTransactionCsv(text)
}

export function amazonCsvRead(read: { amazonCsv?: boolean; note?: string; fileName?: string }) {
  const note = read.note ?? ""
  const fileName = (read.fileName ?? "").toLowerCase()
  return Boolean(read.amazonCsv) || note.startsWith("Amazon CSV:") || fileName.endsWith(".csv")
}

export function classifyAmazonTransaction(type: string, description: string, signed: number): AmazonTransactionKind {
  const text = fold(`${type} ${description}`)
  if (/\bfba\b|versand durch amazon|fulfillment by amazon|fba[- ]geb/.test(text)) return "fba"
  if (/werbekosten|advertis|sponsored|amazon ads|reklame/.test(text)) return "ads"
  if (/abonnement|professional|subscription|seller.?abo/.test(text)) return "subscription"
  if (/bezahlt an amazon|verkauferruckzahlung|seller repayment|kartenruckzahlung/.test(text)) return "card"
  if (/ubertrag|auszahlung|payout|bankkonto ausgezahlt|mikroeinzahlung|disbursement/.test(text)) return "payout"
  if (/bezahlung der bestellung|order payment|bestellung/.test(text) && !/gebuhr/.test(text)) return "sale"
  if (/erstattung|refund/.test(text)) return "refund"
  if (/gebuhr|service-gebuhren|verkaufsgebuhr|commission|fee/.test(text)) return "fee"
  if (signed > 0) return "payout"
  return "other"
}

export function amazonTransactionCategory(kind: AmazonTransactionKind, signed: number): ReceiptCategory {
  if (kind === "subscription" || kind === "fee") return "gebuehr"
  if (kind === "fba") return "fba"
  if (kind === "ads") return "werbung"
  if (kind === "card") return Math.abs(signed) === 46.41 ? "gebuehr" : "werbung"
  if (kind === "sale") return "amazon_sale"
  if (kind === "payout" || kind === "refund") return "payout"
  return signed > 0 ? "payout" : "gebuehr"
}

export function amazonTransactionExpense(kind: AmazonTransactionKind) {
  return kind === "subscription" || kind === "fee" || kind === "fba" || kind === "ads" || kind === "card"
}

function amazonLedgerParty(kind: AmazonTransactionKind, signed: number): AmazonTransactionRow["ledgerParty"] {
  if (!amazonTransactionExpense(kind)) return null
  const category = amazonTransactionCategory(kind, signed)
  if (category === "werbung") return "Реклама Amazon"
  if (category === "fba") return "FBA"
  return "Комиссия Amazon"
}

function amazonHeader(text: string) {
  const table = parseCsv(text)
  for (const row of table.slice(0, 8)) {
    const header = headerMap(row)
    if (header) return header
  }
  return null
}

function headerMap(row: string[]) {
  const date = row.findIndex((cell) => HEADER_DATE.test(cell.trim()))
  const amount = row.findIndex((cell) => HEADER_AMOUNT.test(cell.trim()) || /^summe\b/i.test(cell.trim()))
  if (date < 0 || amount < 0) return null
  const type = row.findIndex((cell) => HEADER_TYPE.test(cell.trim()))
  const description = row.findIndex((cell) => HEADER_DESCRIPTION.test(cell.trim()))
  const looksAmazon = type >= 0 || description >= 0 || row.some((cell) => /transaktion|amazon-gebuhren|produktdetails/i.test(cell))
  if (!looksAmazon) return null
  return {
    date,
    amount,
    type: type >= 0 ? type : null,
    description: description >= 0 ? description : null,
  }
}

function isTotalRow(cells: string[], header: { date: number; amount: number; type: number | null; description: number | null }) {
  const joined = fold(cells.join(" "))
  if (/\b(gesamt|gesamtsumme|total|summe gesamt|итог)\b/.test(joined) && !parseAmazonDate(cells[header.date] ?? "")) return true
  const type = header.type == null ? "" : cells[header.type] ?? ""
  const description = header.description == null ? "" : cells[header.description] ?? ""
  return /^(gesamt|total|summe)$/i.test(type.trim()) || /^(gesamt|total|summe)$/i.test(description.trim())
}

function parseAmazonDate(value: string) {
  const text = value.trim()
  const dotted = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (dotted) return isoDate(dotted[3], dotted[2], dotted[1])
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) return isoDate(iso[1], iso[2], iso[3])
  return null
}

function isoDate(year: string, month: string, day: string) {
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && month.padStart(2, "0") >= "01" && month.padStart(2, "0") <= "12" ? iso : null
}

function parseAmazonAmount(value: string) {
  let text = value.trim().replace(/\s/g, "").replace("€", "").replace(/eur/gi, "")
  if (!text) return null
  const negative = text.startsWith("-") || text.startsWith("(") || text.endsWith("-")
  text = text.replace(/^[-(]+/, "").replace(/[)-]+$/, "")
  if (/^\d{1,3}(\.\d{3})+,\d{2}$/.test(text) || /^\d+,\d{2}$/.test(text)) {
    text = text.replaceAll(".", "").replace(",", ".")
  } else if (/^\d{1,3}(,\d{3})+\.\d{2}$/.test(text)) {
    text = text.replaceAll(",", "")
  }
  const amount = Number(text)
  if (!Number.isFinite(amount)) return null
  const signed = Math.round(amount * 100) / 100
  if (signed === 0) return 0
  return negative ? -Math.abs(signed) : signed
}

function amazonInvoiceNumber(index: number, date: string, type: string, description: string, signed: number) {
  const stamp = `${date.replaceAll("-", "")}${Math.round(Math.abs(signed) * 100)}`
  return `AMZ${index}-${stamp}`.slice(0, 40)
}

function parseCsv(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === ",") {
      row.push(cell)
      cell = ""
      continue
    }
    if (char === "\n") {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
      continue
    }
    if (char === "\r") continue
    cell += char
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

function fold(value: string) {
  return value
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
}
