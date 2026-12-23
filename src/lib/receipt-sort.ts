export const RECEIPT_CATEGORIES = ["fuel", "ads", "broetli", "printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung", "garten", "other"] as const

export type ReceiptCategory = (typeof RECEIPT_CATEGORIES)[number]

export const RECEIPT_LABELS: Record<ReceiptCategory, string> = {
  fuel: "Бензин",
  ads: "Реклама",
  broetli: "Brötli",
  printen: "Printen",
  lizenz: "Лицензия",
  versand: "Доставка",
  verpackung: "Упаковка",
  gebuehr: "Комиссия Amazon",
  werbung: "Реклама Amazon",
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

const VERSAND = [/\bdhl\b/, /deutsche\s+post/]

const VERPACKUNG = [/\bverpackung\b/, /folding\s+box/, /упаковк/]

const GEBUEHR = [/verkaufsgeb[uü]hr/, /amazon-geb/, /selling\s+fee/, /комисси[яи]\s+amazon/]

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
    (left, right) => right.date.localeCompare(left.date) || (right.savedAt ?? "").localeCompare(left.savedAt ?? ""),
  )
}

export function isReceiptCategory(value: unknown): value is ReceiptCategory {
  return typeof value === "string" && (RECEIPT_CATEGORIES as readonly string[]).includes(value)
}

export function receiptVat(gross: number, category: ReceiptCategory) {
  const amount = roundMoney(gross)
  if (category === "garten" || category === "lizenz" || category === "versand" || category === "verpackung" || category === "gebuehr" || category === "werbung") {
    const net = roundMoney((amount * 100) / 119)
    return { rate: 19 as const, net, vat: roundMoney(amount - net), counted: true }
  }
  const net = roundMoney((amount * 100) / 107)
  return { rate: 7 as const, net, vat: roundMoney(amount - net), counted: true }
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
  const payable = labeledAmounts(
    folded,
    /(?:rechnungsbetrag|zahlbetrag|endbetrag|zu zahlen|amount due|gesamtbetrag|gesamtkosten)\s*:?\s*(?:€|eur)?\s*(\d{1,5})[.,](\d{2})/g,
  )
  if (payable.length > 0) return roundMoney(Math.max(...payable))
  const labeled = labeledAmounts(folded, /(?:summe|betrag)\s*:?\s*(?:€|eur)?\s*(\d{1,5})[.,](\d{2})/g)
  if (labeled.length === 0) return null
  return roundMoney(Math.max(...labeled))
}

function labeledAmounts(folded: string, pattern: RegExp) {
  return [...folded.matchAll(pattern)]
    .map((match) => Number(`${match[1]}.${match[2]}`))
    .filter((amount) => Number.isFinite(amount) && amount > 0 && amount <= 100000)
}

function dateFrom(text: string) {
  const labeled = text.match(/(?:rechnungsdatum|datum|date)\s*:?\s*(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/i)
  const dotted = text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/)
  const match = labeled ?? dotted
  if (!match) return null
  const day = match[1].padStart(2, "0")
  const month = match[2].padStart(2, "0")
  const year = match[3].length === 2 ? `20${match[3]}` : match[3]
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
