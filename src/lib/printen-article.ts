export type ArticleLine = {
  date: string | null
  item: string
  quantity: number
  unit: number
  amount: number
  discount: number | null
  article: string | null
}

export function purchaseRowFromText(rest: string): ArticleLine | null {
  const text = rest.replace(/\s+\d{1,2}\s*%$/, "").replace(/\b\d{1,2}\/\d{1,2}\b/g, " ").replace(/\s+/g, " ").trim()
  const euro = String.raw`\d{1,5}(?:[.,]\d{1,2})?`
  const match = text.match(new RegExp(String.raw`^(\d{1,4})\s+(.+?)\s+(\d{2,6})\s+(${euro})\s+(\d{1,2})\s*%\s+(${euro})$`))
  if (!match) return null
  const quantity = Number(match[1])
  const item = match[2].replace(/\s+/g, " ").trim()
  const article = match[3]
  const unit = Number(match[4].replace(",", "."))
  const discount = Number(match[5])
  const amount = Number(match[6].replace(",", "."))
  if (!item || !/^\d{2,6}$/.test(article) || !Number.isInteger(quantity) || quantity < 1) return null
  if (!Number.isInteger(discount) || discount < 1 || discount > 90) return null
  const expected = Math.round(quantity * unit * (100 - discount)) / 100
  if (Math.abs(expected - amount) > 0.05) return null
  return { date: null, item, quantity, unit, amount, discount, article }
}

export function mergeSameArticle<T extends ArticleLine>(lines: readonly T[]): T[] {
  const result: T[] = []
  const at = new Map<string, number>()
  for (const line of lines) {
    const article = line.article?.trim() ?? ""
    if (!/^\d{2,6}$/.test(article)) {
      result.push(line)
      continue
    }
    const index = at.get(article)
    if (index == null) {
      at.set(article, result.length)
      result.push({ ...line, article })
      continue
    }
    const current = result[index]
    result[index] = {
      ...current,
      item: quieterName(current.item, line.item),
      quantity: current.quantity + line.quantity,
      amount: Math.round((current.amount + line.amount) * 100) / 100,
      discount: current.discount === line.discount ? current.discount : null,
    }
  }
  return result
}

const DELIVERY_PERIOD = new RegExp(
  String.raw`(?:verrechnete\s+lieferungen|lieferzeitraum|leistungszeitraum|abrechnungszeitraum)\b[\s\S]{0,80}?(\d{1,2})\s*\.\s*(\d{1,2})\s*\.(?:\s*(20\d{2}|\d{2})\b)?\s*(?:bis|[-–—])\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.(?:\s*(20\d{2}|\d{2})\b)?`,
  "i",
)

export function billedDeliveryDate(text: string, fallbackYear: number): string | null {
  const match = text.match(DELIVERY_PERIOD)
  if (!match) return null
  const startMonth = Number(match[2])
  const startDay = Number(match[1])
  const endMonth = Number(match[5])
  const endDay = Number(match[4])
  const startIsAfterEnd = startMonth > endMonth || (startMonth === endMonth && startDay > endDay)
  const endYear = match[6]
    ? shortYear(match[6])
    : match[3]
      ? shortYear(match[3]) + (startIsAfterEnd ? 1 : 0)
      : fallbackYear + (startIsAfterEnd ? 1 : 0)
  return isoDay(endYear, endMonth, endDay)
}

export function applyBilledPeriod<T extends { date: string | null }>(lines: readonly T[], text: string, fallbackYear: number): T[] {
  const period = billedDeliveryDate(text, fallbackYear)
  if (!period) return [...lines]
  return lines.map((line) => ({ ...line, date: period }))
}

function shortYear(raw: string) {
  const year = Number(raw)
  return raw.length === 2 ? 2000 + year : year
}

function isoDay(year: number, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const text = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  const check = new Date(`${text}T12:00:00Z`)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null
  return text
}

function quieterName(left: string, right: string) {
  const noisy = /von\s+[a-zäöü]+|\d{1,2}\/\d{1,2}/i
  if (noisy.test(left) && !noisy.test(right)) return right
  if (noisy.test(right) && !noisy.test(left)) return left
  return left.length <= right.length ? left : right
}
