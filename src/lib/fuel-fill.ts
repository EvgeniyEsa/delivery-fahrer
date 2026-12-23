export type FuelFill = {
  liters: number | null
  price: number | null
  gross: number | null
}

export type FuelReceipt = {
  category: string
  date: string
  savedAt?: string
  seller: string
  gross: number
  liters?: number | null
  price?: number | null
}

export function fillFromText(text: string): FuelFill {
  const folded = text.toLowerCase().replace(/\s+/g, " ")
  return {
    liters: litersFrom(folded),
    price: priceFrom(folded),
    gross: grossFrom(folded),
  }
}

export function fuelPriceFromFill(fill: { gross: number | null; liters: number | null; price: number | null }) {
  if (fill.price != null && fill.price > 0 && fill.price <= 5) return roundPrice(fill.price)
  if (fill.gross == null || fill.liters == null || fill.liters <= 0) return null
  const price = fill.gross / fill.liters
  if (!Number.isFinite(price) || price <= 0 || price > 5) return null
  return roundPrice(price)
}

export function fuelSpentEuro(litersUsed: number, fill: { gross: number | null; liters: number | null; price: number | null }) {
  const price = fuelPriceFromFill(fill)
  if (price == null || !Number.isFinite(litersUsed) || litersUsed < 0) return null
  return Math.round(litersUsed * price * 100) / 100
}

export function lastFuelFill(rows: readonly FuelReceipt[]) {
  const fuel = rows
    .filter((row) => row.category === "fuel" && row.gross > 0)
    .sort((left, right) => right.date.localeCompare(left.date) || (right.savedAt ?? "").localeCompare(left.savedAt ?? ""))
  const row = fuel[0]
  if (!row) return null
  return {
    date: row.date,
    seller: row.seller,
    gross: row.gross,
    liters: row.liters ?? null,
    price: row.price ?? null,
  }
}

function litersFrom(folded: string) {
  const match = folded.match(/(?:menge|liter|litre|l)\s*:?\s*(\d{1,3})[.,](\d{1,3})\s*(?:l|liter|litre)?/)
    ?? folded.match(/(\d{1,3})[.,](\d{1,3})\s*(?:l|liter|litre)\b/)
  if (!match?.[1] || !match[2]) return null
  const liters = Number(`${match[1]}.${match[2]}`)
  if (!Number.isFinite(liters) || liters <= 0 || liters > 200) return null
  return Math.round(liters * 1000) / 1000
}

function priceFrom(folded: string) {
  const match = folded.match(/(?:preis\s*\/\s*l|eur\s*\/\s*l|€\s*\/\s*l|\/l)\s*:?\s*(\d)[.,](\d{2,3})/)
    ?? folded.match(/(\d)[.,](\d{3})\s*(?:€|eur)?\s*\/\s*l/)
  if (!match?.[1] || !match[2]) return null
  const price = Number(`${match[1]}.${match[2]}`)
  if (!Number.isFinite(price) || price <= 0 || price > 5) return null
  return roundPrice(price)
}

function grossFrom(folded: string) {
  const match = folded.match(/(?:summe|betrag|gesamt)\s*:?\s*(?:€|eur)?\s*(\d{1,4})[.,](\d{2})/)
  if (!match?.[1] || !match[2]) return null
  const gross = Number(`${match[1]}.${match[2]}`)
  return Number.isFinite(gross) && gross > 0 ? Math.round(gross * 100) / 100 : null
}

function roundPrice(price: number) {
  return Math.round(price * 1000) / 1000
}
