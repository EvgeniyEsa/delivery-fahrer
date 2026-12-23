import { KOCKARTZ_COSTS_BEFORE_2027 } from "./kockartz-costs-before-2027.ts"
import { KOCKARTZ_PRICES_2027, KOCKARTZ_PRICES_FROM } from "./kockartz-prices-2027.ts"

export { KOCKARTZ_PRICES_FROM }

export function kockartzPurchaseCost(
  product: { sku?: string; name: string; vendor?: string; cost?: number | null },
  onDate: string,
) {
  if ((product.vendor ?? "") !== "Kockartz") return product.cost ?? null
  if (onDate >= KOCKARTZ_PRICES_FROM) {
    const next = matchNewCost(product.name)
    if (next != null) return next
  }
  return oldCost(product) ?? product.cost ?? null
}

export function kockartzUpcomingCost(product: { name: string; vendor?: string }) {
  if ((product.vendor ?? "") !== "Kockartz") return null
  return matchNewCost(product.name)
}

function oldCost(product: { sku?: string; name: string }) {
  const sku = (product.sku ?? "").trim().toUpperCase()
  if (sku) {
    const bySku = KOCKARTZ_COSTS_BEFORE_2027.find((row) => row.sku.toUpperCase() === sku)
    if (bySku) return bySku.cost
  }
  const key = costKey(product.name)
  const weight = weightOf(product.name)
  const named = KOCKARTZ_COSTS_BEFORE_2027.filter((row) => {
    if (costKey(row.name) !== key) return false
    const rowWeight = weightOf(row.name)
    if (weight == null || rowWeight == null) return weight == null && rowWeight == null
    return weight === rowWeight
  })
  return named.length === 1 ? named[0]?.cost ?? null : null
}

function matchNewCost(name: string) {
  const key = costKey(name)
  if (!key) return null
  const weight = weightOf(name)
  const exact = KOCKARTZ_PRICES_2027.filter((row) => costKey(row.name) === key)
  if (exact.length === 1) return exact[0]?.price ?? null
  if (exact.length > 1) {
    const ordered = [...exact].sort((left, right) => left.price - right.price)
    if (weight != null && weight <= 400) return ordered[0]?.price ?? null
    if (weight != null && weight >= 800) return ordered[ordered.length - 1]?.price ?? null
    return null
  }
  const alias = ALIASES[key]
  if (!alias) return null
  const aliased = KOCKARTZ_PRICES_2027.filter((row) => costKey(row.name) === alias)
  return aliased.length === 1 ? aliased[0]?.price ?? null : null
}

const ALIASES: Record<string, string> = {
  "baguette a l ancienne 1 2": "baguette a l ancienne halb",
  "mandel spekulatius": "spekulatius mandel",
  "spekulatius schoko": "spekulatius choco",
  "saftprinten mandel milch": "saftprinten mandelmilch",
  lambertusbrot: "lambertus brot",
}

function costKey(name: string) {
  return name
    .trim()
    .toLocaleLowerCase("de-DE")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ß", "ss")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replace(/\bnr\.?\s*\d+\b/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s?(?:g|kg)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function weightOf(name: string) {
  const match = name.toLocaleLowerCase("de-DE").match(/(\d+)\s*g\b/)
  return match ? Number(match[1]) : null
}
