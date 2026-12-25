import { receiptInvoiceNumber } from "./receipt-number.ts"
import { applyBilledPeriod, mergeSameArticle, purchaseRowFromText } from "./printen-article.ts"
import { EXPENSE_PARTIES, LEDGER_PARTIES, type LedgerEntry } from "./printen-ledger-types.ts"

export type InvoiceParty = (typeof LEDGER_PARTIES)[number]

export type PurchasePrice = {
  party: InvoiceParty
  item: string
  unit: number
}

export type InvoiceLine = {
  date: string | null
  item: string
  quantity: number
  unit: number
  amount: number
  discount: number | null
  article: string | null
}

const MAX_LINES = 400

export type ExpenseDraft = {
  date: string
  party: (typeof EXPENSE_PARTIES)[number]
  item: string
  amount: number
  note: string
}

export function parseExpenseDocument(rows: string[]): { ok: true; expense: ExpenseDraft } | { ok: false; error: string } {
  const text = rows.join("\n")
  if (!/lizenzero|verpackungslizenz/i.test(text)) {
    return { ok: false, error: "Не вижу в файле лицензию. Для пекарни нужна накладная с товаром, штуками и суммой." }
  }
  const debit = text.match(/(?:Fälligkeit|Faelligkeit|zahlbar bis|Abbuchung(?:sdatum)?|Valuta)\s*:?\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/i)
  const issued = text.match(/Datum:\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/)
  const chosen = debit ?? issued
  const date = chosen ? expenseDate(chosen[3], chosen[2], chosen[1]) : null
  if (!date) return { ok: false, error: "В счёте нет даты оплаты." }
  const gross = text.match(/Gesamtkosten:\s*(\d{1,5}(?:,\d{2})?)\s*€/)
  const amount = gross ? Number(gross[1].replace(",", ".")) : null
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return { ok: false, error: "В счёте нет итоговой суммы." }
  const number = text.match(/Rechnung Nr\.\s*(\d+)/)
  const shown = `${chosen?.[1]}.${chosen?.[2]}.${chosen?.[3]}`
  const note = debit
    ? `Дата оплаты ${shown}. Сумма ${amount.toFixed(2).replace(".", ",")} € входит в расходы этого месяца.`
    : `Отдельной даты списания нет. Оплата SEPA Lastschrift, беру дату счёта ${shown}. Вся сумма входит в расходы этого месяца.`
  return {
    ok: true,
    expense: {
      date,
      party: "Лицензия",
      item: number ? `Verpackungslizenz, Rechnung ${number[1]}` : "Verpackungslizenz",
      amount: Math.round(amount * 100) / 100,
      note,
    },
  }
}

export function parseBillExpense(rows: string[]): { ok: true; expense: ExpenseDraft } | { ok: false; error: string } {
  const text = rows.join("\n")
  if (detectParty(text)) return { ok: false, error: "В накладной нет позиций Printen. Остальную выпечку не записываю." }
  const paid = labeledDate(text, /Fälligkeit|Faelligkeit|zahlbar bis|Abbuchung(?:sdatum)?|Valuta/i)
  const issued = labeledDate(text, /Rechnungsdatum|Invoice date|Datum/i)
  const chosen = paid ?? issued
  if (!chosen) return { ok: false, error: "В счёте нет даты." }
  const amount = billTotal(rows)
  if (amount == null) return { ok: false, error: "В счёте нет итоговой суммы." }
  const party = billParty(text)
  const number = billNumber(text)
  const item = (number ? `Счёт ${number}` : billTitle(rows)).slice(0, 120)
  const shown = `${chosen.day}.${chosen.month}.${chosen.year}`
  const note = paid
    ? `Дата оплаты ${shown}. Сумма ${amount.toFixed(2).replace(".", ",")} € входит в расходы этого месяца.`
    : `Даты оплаты нет. Беру дату счёта ${shown}. Вся сумма входит в расходы этого месяца.`
  return {
    ok: true,
    expense: { date: chosen.iso, party, item, amount, note },
  }
}

export function parseDhlExpense(
  rows: string[],
  fileName = "",
): { ok: true; expense: ExpenseDraft } | { ok: false; error: string } | null {
  const text = `${fileName}\n${rows.join("\n")}`
  if (!/\bDHL\b|deutsche post|dhl\.(?:de|com)/i.test(text)) return null
  const paid = labeledDate(text, /Fälligkeit|Faelligkeit|zahlbar bis|Abbuchung(?:sdatum)?|Valuta|due date/i)
  const issued =
    labeledDate(text, /Rechnungsdatum|Invoice date|Belegdatum|Datum/i) ??
    monthNameDate(text) ??
    firstNumericDate(text)
  const chosen = paid ?? issued
  if (!chosen) return { ok: false, error: "В счёте DHL нет даты." }
  const amount = dhlInvoiceTotal(rows) ?? billTotal(rows) ?? moneyAfterLabel(text, /rechnungsbetrag|zahlbetrag|endbetrag|gesamtbetrag|bruttobetrag|zu zahlen|amount due|total/i) ?? largestMoney(rows)
  if (amount == null) return { ok: false, error: "В счёте DHL нет итоговой суммы." }
  const labeled = text.match(/(?:Rechnungsnummer|Rechnungs-Nr\.?|Invoice(?:\s+(?:no|number))?|Belegnummer|Sendungsnummer)\s*[:.#]?\s*([A-Z0-9][A-Z0-9/-]*\d[A-Z0-9/-]*)/i)
  const number = receiptInvoiceNumber(rows.join("\n"), fileName) || labeled?.[1] || ""
  const item = (number ? `Отправка DHL ${number}` : "Отправка DHL").slice(0, 120)
  const shown = `${chosen.day}.${chosen.month}.${chosen.year}`
  const note = paid
    ? `Дата оплаты ${shown}. Сумма ${amount.toFixed(2).replace(".", ",")} € — отправка посылок, входит в расходы этого месяца.`
    : `Даты оплаты нет. Беру дату счёта ${shown}. Сумма ${amount.toFixed(2).replace(".", ",")} € — отправка посылок, входит в расходы этого месяца.`
  return {
    ok: true,
    expense: { date: chosen.iso, party: "DHL", item, amount, note },
  }
}

function billParty(text: string): ExpenseDraft["party"] {
  if (/amazon/i.test(text) && /werb|advertis|sponsored/i.test(text)) return "Реклама Amazon"
  if (/amazon/i.test(text) && /gebühr|gebuehr|fee|commission|verkauf/i.test(text)) return "Комиссия Amazon"
  if (/verpackung/i.test(text)) return "Verpackung"
  if (/lizenz/i.test(text)) return "Лицензия"
  return "Прочее"
}

function billTitle(rows: string[]) {
  const line = rows.find((row) => {
    const text = row.trim()
    return text.length > 3 && /[a-zäöüß]/i.test(text) && !/^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/.test(text)
  })
  return line?.replace(/\s+/g, " ").trim().slice(0, 120) || "Счёт"
}

export function samePrintenExpense(
  entry: { kind: string; party: string; sort: string; amount: number },
  expense: { party: string; date: string; amount: number },
) {
  return entry.kind === "expense" && entry.party === expense.party && entry.sort === expense.date && entry.amount === expense.amount
}

function billNumber(text: string) {
  const labeled = text.match(
    /(?:Rechnungsnummer|Rechnungs-Nr\.?|Invoice(?:\s+(?:no|number))?|Belegnummer)\s*[:.#]?\s*([A-Z0-9][A-Z0-9/-]*\d[A-Z0-9/-]*)/i,
  )
  if (labeled) return labeled[1]
  const fallback = text.match(/(?:Rechnung|Invoice|Beleg)\s*(?:Nr\.?|no\.?)?\s*[:#]?\s*([A-Z0-9][A-Z0-9/-]*\d[A-Z0-9/-]*)/i)
  return fallback?.[1] ?? null
}

function dhlInvoiceTotal(rows: string[]) {
  const text = rows.join("\n")
  const gross = text.match(/Rechnungsbetrag\s*\(\s*inklusive[^)]*\)\s*:?\s*(\d{1,5}(?:[.,]\d{2})?)\s*(?:€|EUR)/i)
  const labeled = gross ?? text.match(/(?:Gesamtsumme Brutto|Rechnungsbetrag)\s*:?\s*(\d{1,5}(?:[.,]\d{2})?)\s*(?:€|EUR)/i)
  if (!labeled?.[1]) return null
  const amount = Number(labeled[1].replace(",", "."))
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return null
  return Math.round(amount * 100) / 100
}

function billTotal(rows: string[]) {
  const groups = [
    /rechnungsbetrag|zahlbetrag|endbetrag|amount due|zu zahlen|invoice total/i,
    /gesamtsumme|gesamtkosten|gesamtbetrag|bruttobetrag/i,
    /\b(?:gesamt|summe|total|betrag)\b/i,
  ]
  for (const label of groups) {
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      if (!label.test(rows[index])) continue
      if (/\b(?:ust|mwst|vat|netto|ohne)\b/i.test(rows[index]) && !/inklusive|gesamt|brutto|zahlbetrag|invoice total|amount due|zu zahlen/i.test(rows[index])) {
        continue
      }
      for (const line of [rows[index], rows[index + 1], rows[index + 2]]) {
        if (!line) continue
        const money = lastMoney(line)
        if (money != null) return money
      }
    }
  }
  return vatGross(rows) ?? columnGross(rows)
}

function vatGross(rows: string[]) {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const line = rows[index]
    if (!/19(?:[.,]00)?\s*%/.test(line)) continue
    const amounts = moneyList(line)
    if (amounts.length < 2) continue
    return amounts[amounts.length - 1]
  }
  return null
}

function columnGross(rows: string[]) {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const amounts = moneyList(rows[index])
    if (amounts.length < 3) continue
    return amounts[amounts.length - 1]
  }
  return null
}

function moneyList(line: string) {
  const amounts: number[] = []
  for (const match of line.matchAll(/(\d{1,3}(?:\.\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2})/g)) {
    const end = (match.index ?? 0) + match[1].length
    if (/^[./]\d{2,4}/.test(line.slice(end, end + 5))) continue
    if (line.slice(end, end + 1) === "%") continue
    const amount = lastMoney(match[1])
    if (amount != null) amounts.push(amount)
  }
  return amounts
}

function moneyAfterLabel(text: string, label: RegExp) {
  const match = text.match(new RegExp(`(?:${label.source})[^\\d]{0,60}(\\d{1,3}(?:\\.\\d{3})+,\\d{2}|\\d{1,3}(?:,\\d{3})+\\.\\d{2}|\\d+[.,]\\d{2})`, label.flags))
  if (!match) return null
  return lastMoney(match[1])
}

function largestMoney(rows: string[]) {
  let best: number | null = null
  for (const row of rows) {
    const matches = [...row.matchAll(/(\d{1,3}(?:\.\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2})/g)]
    for (const match of matches) {
      const end = (match.index ?? 0) + match[1].length
      if (/^[./]\d{2,4}/.test(row.slice(end, end + 5))) continue
      const amount = lastMoney(match[1])
      if (amount == null) continue
      if (best == null || amount > best) best = amount
    }
  }
  return best
}

function lastMoney(line: string) {
  const matches = [...line.matchAll(/(\d{1,3}(?:\.\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2})/g)]
  const raw = matches.findLast((match) => !/^[./]\d{2,4}/.test(line.slice((match.index ?? 0) + match[1].length, (match.index ?? 0) + match[1].length + 5)))?.[1]
  if (!raw) return null
  const amount = raw.includes(",") && raw.includes(".")
    ? Number(raw.lastIndexOf(",") > raw.lastIndexOf(".") ? raw.replaceAll(".", "").replace(",", ".") : raw.replaceAll(",", ""))
    : Number(raw.replace(",", "."))
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return null
  return Math.round(amount * 100) / 100
}

const MONTH_NUMBERS: Array<[RegExp, number]> = [
  [/januar|jan\b/i, 1],
  [/februar|feb\b/i, 2],
  [/märz|maerz|mär\b|marz/i, 3],
  [/april|apr\b/i, 4],
  [/\bmai\b/i, 5],
  [/juni|jun\b/i, 6],
  [/juli|jul\b/i, 7],
  [/august|aug\b/i, 8],
  [/september|sep\b/i, 9],
  [/oktober|okt\b/i, 10],
  [/november|nov\b/i, 11],
  [/dezember|dez\b/i, 12],
]

function monthNameDate(text: string) {
  const match = text.match(/(\d{1,2})\.?\s+([A-Za-zÄÖÜäöü]+)\s+(20\d{2}|\d{2})/)
  if (!match) return null
  const month = MONTH_NUMBERS.find(([pattern]) => pattern.test(match[2]))?.[1]
  if (!month) return null
  return dateParts(Number(match[1]), month, fullYear(match[3], 0))
}

function firstNumericDate(text: string) {
  const match = text.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/)
  if (!match) return null
  return dateParts(Number(match[1]), Number(match[2]), fullYear(match[3], 0))
}

function dateParts(day: number, month: number, year: number) {
  const iso = year ? isoDate(year, month, day) : null
  if (!iso) return null
  return { iso, year: String(year), month: String(month).padStart(2, "0"), day: String(day).padStart(2, "0") }
}

function labeledDate(text: string, label: RegExp) {
  const match = text.match(new RegExp(`(?:${label.source})\\s*:?\\s*(\\d{1,2})[./](\\d{1,2})[./](\\d{2,4})`, label.flags))
  if (!match) return null
  return dateParts(Number(match[1]), Number(match[2]), fullYear(match[3], 0))
}

function expenseDate(year: string, month: string, day: string) {
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  const check = new Date(`${iso}T12:00:00Z`)
  if (check.getUTCFullYear() !== Number(year) || check.getUTCMonth() + 1 !== Number(month) || check.getUTCDate() !== Number(day)) {
    return null
  }
  return iso
}

export function parsePurchaseDocument(
  rows: string[],
  knownItems: string[],
  fallbackYear: number,
  priced: PurchasePrice[] = [],
): { ok: true; party: InvoiceParty | null; lines: InvoiceLine[] } | { ok: false; error: string } {
  const text = rows.join("\n")
  const party = detectParty(text)
  if (party === "mixed") {
    return { ok: false, error: "В файле несколько пекарен. Загрузите накладную одной пекарни." }
  }
  const year = documentYear(text, fallbackYear)
  const lines: InvoiceLine[] = []
  let currentDate: string | null = documentDate(text, year)
  let sawOtherBakery = false
  for (const row of rows) {
    const line = cleanLine(row)
    if (!line || /https?:|amazon\.|у меня|должен быть/i.test(line)) continue
    const headed = leadingDate(line, year)
    if (headed.date) currentDate = headed.date
    const parsed = headed.rest ? parseBody(headed.rest) : null
    if (!parsed) continue
    const item = canonicalItem(parsed.item, knownItems)
    const known = knownItems.some((name) => looseKey(name) === looseKey(item))
    if (!isPrintenItem(parsed.item) && !known) {
      sawOtherBakery = true
      continue
    }
    lines.push({
      date: headed.date ?? currentDate,
      item,
      quantity: parsed.quantity,
      unit: parsed.unit,
      amount: parsed.amount,
      discount: parsed.discount,
      article: parsed.article,
    })
    if (lines.length > MAX_LINES) {
      return { ok: false, error: "В файле слишком много строк для одной накладной." }
    }
  }
  if (lines.length === 0) {
    return {
      ok: false,
      error: sawOtherBakery
        ? "В накладной нет позиций Printen. Остальную выпечку не записываю."
        : "Не вижу строк с товаром, штуками, ценой и суммой. Нужна накладная одной пекарни.",
    }
  }
  const detected = party ?? inferPurchaseParty(lines, priced)
  return { ok: true, party: detected, lines: applyBilledPeriod(mergeSameArticle(lines), text, year) }
}

export function isPrintenItem(item: string) {
  return /printe|m[oö]ppchen/i.test(item)
}

export function purchaseLineHolds(quantity: number, unit: number, amount: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) return false
  if (unit <= 0 || unit > 100 || amount <= 0 || amount > 5000) return false
  const expected = Math.round(quantity * unit * 100) / 100
  if (expected <= 0) return false
  const ratio = amount / expected
  return ratio >= 0.5 && ratio <= 1.2
}

function parseBody(rest: string): { item: string; quantity: number; unit: number; amount: number; discount: number | null; article: string | null } | null {
  const fromArticleRow = purchaseRowFromText(rest)
  if (fromArticleRow) return fromArticleRow
  const text = rest.replace(/\s+\d{1,2}\s*%$/, "").replace(/\b\d{1,2}\/\d{1,2}\b/g, " ").replace(/\s+/g, " ").trim()
  if (numberCount(text) > 6) return null
  const euro = String.raw`\d{1,5}(?:[.,]\d{1,2})?`
  const discounted = text.match(new RegExp(String.raw`^(\d{1,4})\s+(.+?)\s+(\d{2,6})\s+(${euro})\s+(\d{1,2})\s*%\s+(${euro})$`))
  const fromDiscount = discounted
    ? lineFrom(discounted[2], discounted[1], discounted[4], discounted[6], Number(discounted[5]), discounted[3])
    : null
  if (fromDiscount) return fromDiscount
  const nameFirst = text.match(new RegExp(String.raw`^(.+?)\s+(\d{1,4})\s+(\d{1,4})\s+(${euro})\s+(${euro})$`))
  const fromName = nameFirst && nameFirst[2] === nameFirst[3]
    ? lineFrom(nameFirst[1].replace(/^\d{1,6}\s+/, ""), nameFirst[3], nameFirst[4], nameFirst[5])
    : lineFromMatch(text.match(new RegExp(String.raw`^(.+?)\s+(\d{1,4})\s+(${euro})\s+(${euro})$`)))
  if (fromName) return fromName
  const withArticle = text.match(new RegExp(String.raw`^(\d{1,4})\s+(.+?)\s+(\d{2,6})\s+(${euro})\s+(${euro})$`))
  const fromArticle = withArticle ? lineFrom(withArticle[2], withArticle[1], withArticle[4], withArticle[5], null, withArticle[3]) : null
  if (fromArticle) return fromArticle
  const articleFirst = text.match(new RegExp(String.raw`^(\d{1,4})\s+(\d{2,6})\s+(${euro})\s+(${euro})\s*(.+)$`))
  const fromNumbers = articleFirst ? lineFrom(articleFirst[5], articleFirst[1], articleFirst[3], articleFirst[4], null, articleFirst[2]) : null
  if (fromNumbers) return fromNumbers
  const quantityFirst = text.match(new RegExp(String.raw`^(\d{1,4})\s+(.+?)\s+(${euro})\s+(${euro})$`))
  return quantityFirst ? lineFrom(quantityFirst[2], quantityFirst[1], quantityFirst[3], quantityFirst[4]) : null
}

function lineFromMatch(match: RegExpMatchArray | null) {
  if (!match) return null
  return lineFrom(match[1], match[2], match[3], match[4])
}

function lineFrom(
  name: string,
  quantityText: string,
  unitText: string,
  amountText: string,
  discount: number | null = null,
  article: string | null = null,
) {
  const item = tidy(name)
  const quantity = Number(quantityText)
  const unit = parseEuro(unitText)
  const amount = parseEuro(amountText)
  if (!item || unit == null || amount == null) return null
  if (!/[a-zäöüß]/i.test(item)) return null
  if (/mwst|umsatzsteuer|summe|gesamt|insgesamt|insgesammt|rabatt|skonto|porto|stück|preis|betrag|bezeichnung|rechnungsbetrag/i.test(item)) return null
  if ((item.match(/beutel/gi) ?? []).length > 1 || (item.match(/200\s*g/gi) ?? []).length > 1) return null
  if (discount != null) {
    if (!Number.isInteger(discount) || discount < 1 || discount > 90) return null
    const expected = Math.round(quantity * unit * (100 - discount)) / 100
    if (Math.abs(expected - amount) > 0.05) return null
  } else if (!purchaseLineHolds(quantity, unit, amount)) {
    return null
  }
  return { item, quantity, unit, amount, discount, article: article && /^\d{2,6}$/.test(article) ? article : null }
}

function documentDate(text: string, fallbackYear: number) {
  const match = text.match(/(?:Datum:\s*)?(\d{1,2})[./](\d{1,2})[./](\d{2,4})/i)
  if (!match) return null
  return isoDate(fullYear(match[3], fallbackYear), Number(match[2]), Number(match[1]))
}

export function inferPurchaseParty(lines: InvoiceLine[], priced: PurchasePrice[]) {
  const votes = new Map<InvoiceParty, number>()
  for (const line of lines) {
    const key = looseKey(line.item)
    const parties = new Set<InvoiceParty>()
    for (const row of priced) {
      if (looseKey(row.item) !== key || Math.abs(row.unit - line.unit) > 0.02) continue
      parties.add(row.party)
    }
    if (parties.size !== 1) continue
    const party = [...parties][0]
    votes.set(party, (votes.get(party) ?? 0) + 1)
  }
  const ranked = [...votes.entries()].sort((left, right) => right[1] - left[1])
  if (ranked.length === 0) return null
  if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) return null
  return ranked[0][0]
}

function detectParty(text: string): InvoiceParty | "mixed" | null {
  const found = new Set<InvoiceParty>()
  if (/heidb[uü]chel/i.test(text)) found.add("Heidbüchel")
  if (/kockartz/i.test(text)) found.add("Kockartz")
  if (/\bmoss\b/i.test(text)) found.add("Moss")
  if (found.size > 1) return "mixed"
  return [...found][0] ?? null
}

function documentYear(text: string, fallback: number) {
  const years = [...text.matchAll(/\b(20\d{2})\b/g)].map((match) => Number(match[1]))
  if (years.length === 0) return fallback
  const counts = new Map<number, number>()
  for (const year of years) counts.set(year, (counts.get(year) ?? 0) + 1)
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0][0]
}

function leadingDate(line: string, year: number) {
  const range = line.match(
    /^(\d{1,2})\.(\d{1,2})\.?(?:(\d{2,4}))?\s*[-–—]\s*(\d{1,2})\.(\d{1,2})\.?(?:(\d{2,4}))?(?:\s+|$)/,
  )
  if (range) {
    const startYear = fullYear(range[3], year)
    let endYear = fullYear(range[6], startYear)
    const start = isoDate(startYear, Number(range[2]), Number(range[1]))
    let end = isoDate(endYear, Number(range[5]), Number(range[4]))
    if (start && end && !range[3] && !range[6] && end < start) {
      endYear += 1
      end = isoDate(endYear, Number(range[5]), Number(range[4]))
    }
    return { date: end ?? start, rest: line.slice(range[0].length).trim() }
  }
  const single = line.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:\s+|$)/)
  if (single) {
    return {
      date: isoDate(fullYear(single[3], year), Number(single[2]), Number(single[1])),
      rest: line.slice(single[0].length).trim(),
    }
  }
  return { date: null, rest: line }
}

function fullYear(raw: string | undefined, fallback: number) {
  if (!raw) return fallback
  const year = Number(raw)
  return raw.length === 2 ? 2000 + year : year
}

function isoDate(year: number, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const text = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  const check = new Date(`${text}T12:00:00Z`)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null
  return text
}

function canonicalItem(item: string, knownItems: string[]) {
  if (looseKey(item) === looseKey("Dinkelprinten")) return "Dinkelprinten mit Cranberries"
  if (/mitgenommen/i.test(item) && /wei[sß]/i.test(item)) return "Nußprinten weiß"
  if (/printenholzkiste/i.test(item) && /\b2er\b/i.test(item)) return "Holzkiste 2er"
  const key = looseKey(item)
  const hits = knownItems.filter((name) => looseKey(name) === key)
  if (hits.length === 0) return item
  return hits.sort((left, right) => right.length - left.length)[0]
}

export function looseKey(name: string) {
  const text = name
    .toLocaleLowerCase("de")
    .replaceAll("ß", "ss")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("2oo", "200")
    .replaceAll("beutel", "")
    .replace(/(\d)\s*gr\b/g, "$1g")
    .replace(/(\d)\s*g\b/g, "$1g")
  return text
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .sort()
    .join("")
}

function tidy(name: string) {
  let text = name.replace(/\s+/g, " ").replace(/2[oO]{2}/g, "200").trim()
  const letters = text.replace(/[^A-Za-zÄÖÜäöüß]/g, "")
  if (letters && letters === letters.toLocaleUpperCase("de")) {
    const lower = text.toLocaleLowerCase("de")
    text = lower.charAt(0).toLocaleUpperCase("de") + lower.slice(1)
  }
  return text
    .replace(/\bbeutel\b/gi, "")
    .replace(/(\d+)\s*g(?:r)?\b/gi, " $1 g")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
}

function cleanLine(row: string) {
  return row.replace(/€/g, "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
}

function parseEuro(raw: string) {
  if (!/^\d{1,5}(?:[.,]\d{1,2})?$/.test(raw)) return null
  const number = raw.includes(",") ? Number(raw.replaceAll(".", "").replace(",", ".")) : Number(raw)
  if (!Number.isFinite(number)) return null
  return Math.round(number * 100) / 100
}

function numberCount(value: string) {
  return value.match(/\d+(?:[.,]\d+)?/g)?.length ?? 0
}

export function knownPurchaseNames(entries: LedgerEntry[], party: InvoiceParty | null) {
  return entries.filter((item) => item.kind === "purchase" && (party == null || item.party === party)).map((item) => item.item)
}

export function knownPurchasePrices(entries: LedgerEntry[]): PurchasePrice[] {
  return entries.flatMap((item) => {
    if (item.kind !== "purchase" || item.unitPrice == null) return []
    if (!(LEDGER_PARTIES as readonly string[]).includes(item.party)) return []
    return [{ party: item.party as InvoiceParty, item: item.item, unit: item.unitPrice }]
  })
}
