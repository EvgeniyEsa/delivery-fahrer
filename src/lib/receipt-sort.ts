import { sellerFromReceiptText } from "./receipt-seller.ts"

export const RECEIPT_CATEGORIES = ["fuel", "ads", "broetli", "software", "printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung", "fba", "payout", "amazon_sale", "garten", "other"] as const

export type ReceiptCategory = (typeof RECEIPT_CATEGORIES)[number]

export const RECEIPT_LABELS: Record<ReceiptCategory, string> = {
  fuel: "Бензин",
  ads: "Реклама",
  broetli: "Brötli",
  software: "Софт",
  printen: "Printen",
  lizenz: "Лицензия",
  versand: "Доставка",
  verpackung: "Упаковка",
  gebuehr: "Комиссия Amazon",
  werbung: "Реклама Amazon",
  fba: "FBA",
  payout: "Выплата Amazon",
  amazon_sale: "Продажа Amazon",
  garten: "Gartenarbeit",
  other: "Прочее",
}

export type ReceiptRow = {
  id: string
  date: string
  dateRecognized: boolean
  savedAt?: string
  seller: string
  category: ReceiptCategory
  gross: number
  vat: number
  counted: boolean
  column?: "lieferung" | "garten" | "printen"
}

export type ReceiptGuess = {
  category: ReceiptCategory | null
  sure: boolean
  seller: string
  amount: number | null
  date: string | null
  signals: ReceiptCategory[]
}

const FUEL = [
  /\btankstelle\b/,
  /\baral\b/,
  /\bshell\b/,
  /\besso\b/,
  /\bagip\b/,
  /\borlen\b/,
  /\bwestfalen\b/,
  /\bavia\b/,
  /\bhoyer\b/,
  /\bbft\b/,
  /\bhem\b/,
  /\bdiesel\b/,
  /\bkraftstoff\b/,
  /\bbenzin\b/,
  /\bбензин\b/,
  /\bазс\b/,
  /super\s*e10/,
  /super\s*plus/,
  /zapfs[aä]ule/,
  /tankbeleg/,
  /\bjet\b[\s\S]{0,40}\b(?:tankstelle|diesel|super|kraftstoff|benzin)\b/,
  /\b(?:tankstelle|diesel|super|kraftstoff|benzin)\b[\s\S]{0,40}\bjet\b/,
]

const ADS = [
  /google\s*ads/,
  /\badwords\b/,
  /meta\s*ads/,
  /facebook\s*ads/,
  /\bwerbung\b/,
  /\badvertising\b/,
  /anzeigenkampagne/,
  /\bреклама\b/,
  /\b(?:google|meta|facebook|instagram)\b[\s\S]{0,40}\b(?:kampagne|anzeige|ads)\b/,
]

const PRINTEN = [/printen/, /spekulatius/, /\bпринтен\b/, /\bamazon\b/, /mandel-nougat/, /holzkiste/]
const BROETLI = [/br[oö]tchen/, /croissant/, /baguette/, /булоч/]

const LIZENZ = [/lizenzero/, /verpackungslizenz/, /\blizenz\b/, /лиценз/]

const SOFTWARE = [/x subscription/, /\bsoftware\b/, /\bсофт\b/]

const VERSAND = [/\bdhl\b/, /deutsche\s+post/]

const VERPACKUNG = [/\bverpackung\b/, /folding\s+box/, /упаковк/]

const GEBUEHR = [/verkaufsgeb[uü]hr/, /verk[aä]ufergeb/, /verkaeufergeb/, /steuergutschrift/, /amazon-geb/, /selling\s+fee/, /комисси[яи]\s+amazon/]

const WERBUNG = [/amz\s+reklame/, /amazon[\s\S]{0,40}(?:werbung|reklame|ads)/, /реклама\s+amazon/]

const BRANDS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\baral\b/, name: "Aral" },
  { pattern: /\bshell\b/, name: "Shell" },
  { pattern: /\besso\b/, name: "Esso" },
  { pattern: /\bjet\b/, name: "JET" },
  { pattern: /google\s*ads|\badwords\b/, name: "Google Ads" },
  { pattern: /meta\s*ads|\bfacebook\b/, name: "Meta" },
  { pattern: /\bamazon\b/, name: "Amazon" },
  { pattern: /\bdhl\b|deutsche\s+post/, name: "DHL" },
  { pattern: /heidb[uü]chel/, name: "Heidbüchel" },
  { pattern: /\bkockartz\b/, name: "Kockartz" },
  { pattern: /\bmoss\b/, name: "Moss" },
]

export function guessReceipt(text: string): ReceiptGuess {
  const folded = fold(text)
  const signals = signalsIn(folded)
  const sure = signals.length === 1
  return {
    category: sure ? signals[0] : null,
    sure,
    seller: sellerFrom(text, folded),
    amount: amountFrom(folded),
    date: dateFrom(text),
    signals,
  }
}

export function uploadDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now)
}

export function receiptRecordDate(recognized: string | null, uploadedOn: string) {
  if (recognized && /^\d{4}-\d{2}-\d{2}$/.test(recognized)) {
    return { date: recognized, recognized: true }
  }
  return { date: uploadedOn, recognized: false }
}

export function sortReceipts<T extends { date: string; savedAt?: string }>(rows: readonly T[]) {
  return [...rows].sort(
    (left, right) => (right.savedAt ?? "").localeCompare(left.savedAt ?? "") || right.date.localeCompare(left.date),
  )
}

export function isReceiptCategory(value: unknown): value is ReceiptCategory {
  return typeof value === "string" && (RECEIPT_CATEGORIES as readonly string[]).includes(value)
}

export type ReceiptVatRate = 0 | 7 | 19

export function isReceiptVatRate(value: unknown): value is ReceiptVatRate {
  return value === 0 || value === 7 || value === 19
}

export function receiptVat(gross: number, category: ReceiptCategory, rate?: ReceiptVatRate) {
  const amount = roundMoney(gross)
  const chosen = rate ?? categoryVatRate(category)
  if (chosen === 0) return { rate: 0 as const, net: amount, vat: 0, counted: false }
  const net = roundMoney((amount * 100) / (100 + chosen))
  return { rate: chosen, net, vat: roundMoney(amount - net), counted: true }
}

function categoryVatRate(category: ReceiptCategory): ReceiptVatRate {
  if (category === "payout" || category === "amazon_sale" || category === "software") return 0
  if (category === "garten" || category === "lizenz" || category === "versand" || category === "verpackung" || category === "gebuehr" || category === "werbung" || category === "fba") return 19
  return 7
}

export function receiptCheck(
  datev: number,
  rows: readonly { date: string; counted: boolean; vat: number }[],
  year: number,
) {
  const prefix = `${year}-`
  const receipts = roundMoney(
    rows.filter((row) => row.counted && row.date.startsWith(prefix)).reduce((sum, row) => sum + row.vat, 0),
  )
  const booked = roundMoney(datev)
  return { datev: booked, receipts, gap: roundMoney(booked - receipts) }
}

export function vorsteuerFromPapers(months: readonly { lines: readonly { label: string; amount: number }[] }[]) {
  const hits = months.flatMap((month) => month.lines).filter((line) => line.label === "Vorsteuer")
  return {
    known: hits.length > 0,
    amount: roundMoney(hits.reduce((sum, line) => sum + line.amount, 0)),
  }
}

function signalsIn(folded: string): ReceiptCategory[] {
  const found: ReceiptCategory[] = []
  if (FUEL.some((pattern) => pattern.test(folded))) found.push("fuel")
  if (ADS.some((pattern) => pattern.test(folded))) found.push("ads")
  if (SOFTWARE.some((pattern) => pattern.test(folded))) found.push("software")
  if (LIZENZ.some((pattern) => pattern.test(folded))) found.push("lizenz")
  if (VERSAND.some((pattern) => pattern.test(folded))) found.push("versand")
  if (VERPACKUNG.some((pattern) => pattern.test(folded))) found.push("verpackung")
  if (GEBUEHR.some((pattern) => pattern.test(folded))) found.push("gebuehr")
  if (WERBUNG.some((pattern) => pattern.test(folded))) found.push("werbung")
  if (PRINTEN.some((pattern) => pattern.test(folded)) && !found.includes("gebuehr") && !found.includes("werbung") && !found.includes("lizenz")) {
    found.push("printen")
  }
  if (BROETLI.some((pattern) => pattern.test(folded)) && !found.includes("printen")) found.push("broetli")
  return found
}

function sellerFrom(text: string, folded: string) {
  const known = sellerFromReceiptText(text)
  if (known) return known
  for (const brand of BRANDS) {
    if (brand.pattern.test(folded)) return brand.name
  }
  if (heidbuechelInvoice(folded)) return "Heidbüchel"
  const line = text
    .split(/\r?\n/)
    .map((row) => row.replace(/\s+/g, " ").trim())
    .find(
      (row) =>
        row.length >= 3 &&
        row.length <= 80 &&
        /[A-Za-zÄÖÜäöüßА-Яа-я]/.test(row) &&
        !/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(row) &&
        !ownCompany(row),
    )
  return (line ?? "").slice(0, 80)
}

function heidbuechelInvoice(folded: string) {
  return /rechnungsnummer/.test(folded) && /verrechnete lieferungen/.test(folded) && /35\s*%/.test(folded)
}

function ownCompany(line: string) {
  return /brötli|broetli|lieferdienst|wolferskaul/i.test(line)
}

function amountFrom(folded: string) {
  const amazonGross = amazonGesamtGross(folded)
  if (amazonGross != null) return amazonGross
  const brutto = labeledAmounts(
    folded,
    new RegExp(`gesamtsumme\\s+brutto\\s*:?\\s*(?:€|eur)?\\s*${MONEY}`, "g"),
  )
  if (brutto.length > 0) return roundMoney(Math.max(...brutto))
  const payable = labeledAmounts(
    folded,
    new RegExp(`(?:rechnungsbetrag|zahlbetrag|endbetrag|zu zahlen|amount due|gesamtbetrag|gesamtkosten|gesamtsumme(?:\\s+(?:netto|brutto))?|total(?:\\s+in\\s+eur)?)\\s*(?:\\([^)]*\\))?\\s*:?\\s*(?:€|eur)?\\s*${MONEY}`, "g"),
  )
  if (payable.length > 0) return roundMoney(Math.max(...payable))
  if (/(?:rechnungsbetrag|gesamtsumme\s+brutto)\s*:?\s*(?:€|eur)?\s*0[.,]00/.test(folded)) return 0
  const labeled = labeledAmounts(folded, new RegExp(`(?:summe|betrag)(?:\\s+von)?\\s*:?\\s*(?:€|eur)?\\s*${MONEY}`, "g"))
  if (labeled.length === 0) return null
  return roundMoney(Math.max(...labeled))
}

const MONEY = "((?:\\d{1,3}(?:\\.\\d{3})+,\\d{2})|(?:\\d{1,5}[.,]\\d{2}))"

function amazonGesamtGross(folded: string) {
  const money = `(-)?\\s*(?:€|eur)?\\s*(-)?\\s*${MONEY}`
  const match = folded.match(new RegExp(`gesamtsumme\\s+${money}\\s+${money}\\s+${money}`))
  if (!match) return null
  const sign = match[7] || match[8] ? -1 : 1
  const amount = sign * parseMoney(match[9] ?? "")
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100000) return null
  return roundMoney(amount)
}

function labeledAmounts(folded: string, pattern: RegExp) {
  return [...folded.matchAll(pattern)]
    .map((match) => parseMoney(match[1] ?? ""))
    .filter((amount) => Number.isFinite(amount) && amount > 0 && amount <= 100000)
}

function parseMoney(raw: string) {
  if (/^\d{1,3}(?:\.\d{3})+,\d{2}$/.test(raw)) return Number(raw.replaceAll(".", "").replace(",", "."))
  const plain = raw.match(/^(\d{1,5})[.,](\d{2})$/)
  return plain ? Number(`${plain[1]}.${plain[2]}`) : NaN
}

function dateFrom(text: string) {
  const labeled = text.match(/(?:ausstellungsdatum(?:\s+der\s+gutschrift)?|rechnungsdatum|invoice\s+date|datum|date)\s*:?\s*(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/i)
  if (labeled) return isoDate(labeled[1], labeled[2], labeled[3])
  const english = englishInvoiceDate(text)
  if (english) return english
  const dotted = text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/)
  if (!dotted) return null
  return isoDate(dotted[1], dotted[2], dotted[3])
}

const ENGLISH_MONTHS: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
}

function englishInvoiceDate(text: string) {
  const labeled = text.match(/(?:invoice\s+date|rechnungsdatum)\s*:?\s*([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/i)
  if (labeled) return isoDate(labeled[2], ENGLISH_MONTHS[labeled[1].toLowerCase()] ?? "", labeled[3])
  const paid = text.match(/paid in full on\s+([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/i)
  if (!paid) return null
  return isoDate(paid[2], ENGLISH_MONTHS[paid[1].toLowerCase()] ?? "", paid[3])
}

function isoDate(dayRaw: string, monthRaw: string, yearRaw: string) {
  if (!monthRaw) return null
  const day = dayRaw.padStart(2, "0")
  const month = monthRaw.padStart(2, "0")
  const year = yearRaw.length === 2 ? `20${yearRaw}` : yearRaw
  const iso = `${year}-${month}-${day}`
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && month >= "01" && month <= "12" && day >= "01" && day <= "31" ? iso : null
}

function fold(text: string) {
  const lower = text.toLowerCase().replace(/\s+/g, " ")
  const ascii = lower.replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss")
  return `${lower}\n${ascii}`
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
