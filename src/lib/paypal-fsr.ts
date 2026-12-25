const MONTHS: Record<string, string> = {
  jan: "01",
  januar: "01",
  feb: "02",
  februar: "02",
  mar: "03",
  mär: "03",
  maer: "03",
  märz: "03",
  apr: "04",
  april: "04",
  mai: "05",
  jun: "06",
  juni: "06",
  jul: "07",
  juli: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  okt: "10",
  oktober: "10",
  nov: "11",
  november: "11",
  dez: "12",
  dezember: "12",
}

const PARENTS = new Set([
  "umsatz",
  "gebühren",
  "gebuehren",
  "konflikte",
  "überweisungen und abbuchungen",
  "ueberweisungen und abbuchungen",
  "einkäufe",
  "einkaeufe",
  "reserven und freigegebene reserven",
  "steuer",
  "andere aktivitäten",
  "andere aktivitaeten",
  "gesamtguthaben",
  "verfügbares guthaben",
  "verfuegbares guthaben",
  "ausstehender betrag",
])

export function isPaypalSummary(raw: string) {
  return /paypal-konto/i.test(raw) && /kontobericht von/i.test(raw)
}

export function parsePaypalSummary(raw: string) {
  if (!isPaypalSummary(raw)) return []
  const date = paypalSummaryEnd(raw)
  if (!date) return []
  const lines: Array<{
    date: string
    amount: number
    signed: number
    direction: "in" | "out"
    counterparty: string
    purpose: string
    investment?: boolean
  }> = []
  for (const row of raw.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const cells = splitCsv(row)
    const purpose = (cells[0] ?? "").trim()
    if (!purpose || PARENTS.has(purpose.toLowerCase())) continue
    const amounts = cells.slice(1).map(parseGerman)
    for (const signed of amounts) {
      if (signed == null || signed === 0) continue
      lines.push({
        date,
        amount: Math.round(Math.abs(signed) * 100) / 100,
        signed: Math.round(signed * 100) / 100,
        direction: signed < 0 ? "out" : "in",
        counterparty: "PayPal",
        purpose,
        investment: signed > 0 && /einzahlungen auf paypal-konto/i.test(purpose) ? true : undefined,
      })
    }
  }
  return lines
}

export function auszugPaypalTransfer(line: { counterparty?: string; purpose?: string }) {
  return /einzahlungen auf paypal-konto|abbuchungen von paypal-konto/i.test(`${line.counterparty ?? ""} ${line.purpose ?? ""}`)
}

export function auszugPaypalTransactionFee(line: { counterparty?: string; purpose?: string; signed: number; private?: boolean }) {
  if (line.signed >= 0 || line.private === true) return false
  return /transaktionsgebühren|transaktionsgebuehren/i.test(`${line.counterparty ?? ""} ${line.purpose ?? ""}`)
}

function paypalSummaryEnd(raw: string) {
  const match = /kontobericht von\s+(\d{1,2})\.\s*([A-Za-zÄÖÜäöü]+)\.?\s+(\d{4})\s+an\s+(\d{1,2})\.\s*([A-Za-zÄÖÜäöü]+)\.?\s+(\d{4})/i.exec(raw)
  if (!match) return ""
  const month = MONTHS[match[5].toLowerCase().replace(/\.$/, "")]
  if (!month) return ""
  return `${match[6]}-${month}-${match[4].padStart(2, "0")}`
}

function splitCsv(row: string) {
  const cells: string[] = []
  let current = ""
  let quoted = false
  for (let index = 0; index < row.length; index += 1) {
    const char = row[index]
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (char === "," && !quoted) {
      cells.push(current)
      current = ""
      continue
    }
    current += char
  }
  cells.push(current)
  return cells
}

function parseGerman(raw: string) {
  const text = raw.trim()
  if (!text) return null
  const negative = text.startsWith("-")
  const value = Number(text.replace(/^[+\-]/, "").replaceAll(".", "").replace(",", "."))
  if (!Number.isFinite(value)) return null
  return negative ? -value : value
}
