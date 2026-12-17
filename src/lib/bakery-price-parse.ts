export type BakeryPriceRow = {
  name: string
  price: number
}

const HEADER = /^(artikel|produkt|product|bezeichnung|preis|price|menge|pos|seite|page|summe|gesamt|mwst|ust|datum|netto|brutto)$/i

export function parsePriceList(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return []
  const table = lines.filter((line) => line.includes(";") || line.includes("\t")).length >= Math.max(2, lines.length / 2)
  const rows = table ? parseTable(lines) : parseLines(lines)
  const byName = new Map<string, BakeryPriceRow>()
  for (const row of rows) {
    const key = priceKey(row.name)
    if (key) byName.set(key, row)
  }
  return [...byName.values()].slice(0, 400)
}

export function priceKey(name: string) {
  return name
    .trim()
    .toLocaleLowerCase("de-DE")
    .replaceAll("ß", "ss")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replace(/\b\d+(?:[.,]\d+)?\s?(?:g|kg|ml|l|stk)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function findSheetPrice(rows: BakeryPriceRow[], name: string) {
  const key = priceKey(name)
  if (!key) return null
  const exact = rows.filter((row) => priceKey(row.name) === key)
  if (exact.length > 0) return exact[exact.length - 1]?.price ?? null
  const base = key.replace(/\b(geschnitten|geschn|schnitt)\b/g, " ").replace(/\s+/g, " ").trim()
  if (base && base !== key) {
    const plain = rows.filter((row) => priceKey(row.name) === base)
    if (plain.length > 0) return plain[plain.length - 1]?.price ?? null
  }
  const loose = rows.filter((row) => {
    const rowKey = priceKey(row.name)
    if (rowKey.length < 6 || key.length < 6) return false
    return rowKey.includes(key) || key.includes(rowKey)
  })
  const prices = [...new Set(loose.map((row) => row.price))]
  return prices.length === 1 ? prices[0] ?? null : null
}

function parseTable(lines: string[]) {
  const split = (line: string) => line.split(line.includes("\t") ? "\t" : ";").map((cell) => cell.trim())
  const cells = lines.map(split)
  const width = Math.max(...cells.map((row) => row.length))
  let nameColumn = 0
  let priceColumn = -1
  let start = 0
  const header = cells[0] ?? []
  const headerPrice = header.findIndex((cell) => /preis|price|€|eur/i.test(cell))
  const headerName = header.findIndex((cell) => /artikel|produkt|product|bezeichnung|name/i.test(cell))
  if (headerPrice >= 0) {
    priceColumn = headerPrice
    nameColumn = headerName >= 0 ? headerName : 0
    start = 1
  } else {
    const scores = Array.from({ length: width }, (_, column) =>
      cells.filter((row) => readMoney(row[column] ?? "") != null).length,
    )
    priceColumn = scores.findIndex((score, index) => score === Math.max(...scores) && score > 0 && index > 0)
    if (priceColumn < 0) priceColumn = scores.findIndex((score) => score > 0)
  }
  if (priceColumn < 0) return []
  const rows: BakeryPriceRow[] = []
  for (const row of cells.slice(start)) {
    const price = readMoney(row[priceColumn] ?? "")
    const name = cleanName(row[nameColumn] ?? "")
    if (price == null || !usableName(name)) continue
    rows.push({ name, price })
  }
  return rows
}

function parseLines(lines: string[]) {
  const rows: BakeryPriceRow[] = []
  for (const line of lines) {
    const money = [...line.matchAll(/(\d{1,4})[.,](\d{2})(?!\d)/g)]
    const chosen = money[0]
    if (!chosen || chosen.index == null) continue
    const price = Number(`${chosen[1]}.${chosen[2]}`)
    if (!Number.isFinite(price) || price <= 0 || price > 500) continue
    const name = cleanName(`${line.slice(0, chosen.index)} ${line.slice(chosen.index + chosen[0].length)}`)
    if (!usableName(name)) continue
    rows.push({ name, price })
  }
  return rows
}

function readMoney(value: string) {
  const match = value.trim().match(/(\d{1,4})[.,](\d{2})(?!\d)/)
  if (!match) return null
  const price = Number(`${match[1]}.${match[2]}`)
  if (!Number.isFinite(price) || price <= 0 || price > 500) return null
  return price
}

function cleanName(value: string) {
  return value
    .replace(/€|eur/gi, " ")
    .replace(/\b(stk|stück|stuck|preis|netto|brutto)\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\d.\-\s]+/, "")
    .replace(/[\d.,\s]+$/, "")
    .trim()
}

function usableName(name: string) {
  if (name.length < 2 || name.length > 80) return false
  if (HEADER.test(name)) return false
  return /[a-zäöüß]/i.test(name)
}
