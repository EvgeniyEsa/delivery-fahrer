import { EXPENSE_PARTIES, LEDGER_PARTIES, type LedgerEntry } from "@/lib/printen-ledger-types"

export type InvoiceParty = (typeof LEDGER_PARTIES)[number]

export type InvoiceLine = {
  date: string | null
  item: string
  quantity: number
  unit: number
  amount: number
}

const MAX_LINES = 80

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
): { ok: true; party: InvoiceParty | null; lines: InvoiceLine[] } | { ok: false; error: string } {
  const text = rows.join("\n")
  const party = detectParty(text)
  if (party === "mixed") {
    return { ok: false, error: "В файле несколько пекарен. Загрузите накладную одной пекарни." }
  }
  const year = documentYear(text, fallbackYear)
  const lines: InvoiceLine[] = []
  let currentDate: string | null = null
  let sawOtherBakery = false
  for (const row of rows) {
    const line = cleanLine(row)
    if (!line || /https?:|amazon\.|у меня|должен быть/i.test(line)) continue
    const headed = leadingDate(line, year)
    if (headed.date) currentDate = headed.date
    const parsed = headed.rest ? parseBody(headed.rest) : null
    if (!parsed) continue
    if (!isPrintenItem(parsed.item)) {
      sawOtherBakery = true
      continue
    }
    lines.push({
      date: headed.date ?? currentDate,
      item: canonicalItem(parsed.item, knownItems),
      quantity: parsed.quantity,
      unit: parsed.unit,
      amount: parsed.amount,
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
  return { ok: true, party, lines }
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

function parseBody(rest: string): { item: string; quantity: number; unit: number; amount: number } | null {
  const text = rest.replace(/\s+\d{1,2}\s*%$/, "").trim()
  if (numberCount(text) > 6) return null
  const moss = text.match(/^(.+?)\s+(\d{1,4})\s+(\d{1,4})\s+(\d{1,5}(?:[.,]\d{1,2})?)\s+(\d{1,5}(?:[.,]\d{1,2})?)$/)
  const match = moss && moss[2] === moss[3]
    ? [moss[0], moss[1].replace(/^\d{1,6}\s+/, ""), moss[3], moss[4], moss[5]]
    : text.match(/^(.+?)\s+(\d{1,4})\s+(\d{1,5}(?:[.,]\d{1,2})?)\s+(\d{1,5}(?:[.,]\d{1,2})?)$/)
  if (!match) return null
  const item = tidy(match[1])
  const quantity = Number(match[2])
  const unit = parseEuro(match[3])
  const amount = parseEuro(match[4])
  if (!item || unit == null || amount == null) return null
  if (!/[a-zäöüß]/i.test(item)) return null
  if (/mwst|umsatzsteuer|summe|gesamt|insgesamt|insgesammt|rabatt|skonto|porto|stück|preis|betrag/i.test(item)) return null
  if ((item.match(/beutel/gi) ?? []).length > 1 || (item.match(/200\s*g/gi) ?? []).length > 1) return null
  if (!purchaseLineHolds(quantity, unit, amount)) return null
  return { item, quantity, unit, amount }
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
  return name.replace(/\s+/g, " ").replace(/2[oO]{2}/g, "200").trim().slice(0, 120)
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
