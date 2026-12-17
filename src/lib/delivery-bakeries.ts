import { formatEuro, roundMoney } from "@/lib/invoice-math"
import type { ClientBakery } from "@/lib/order-changes"
import { bakeryForArticle, isEggName } from "@/lib/product-article"

export const ORDER_BAKERIES = ["Heidbüchel", "Moss", "Kockartz"] as const satisfies readonly ClientBakery[]

const BAKERY_BUTTON_ORDER = ["Heidbüchel", "Kockartz", "Moss"] as const

export function bakeriesInButtonOrder(names: Iterable<string>) {
  const present = new Set(names)
  const ordered = BAKERY_BUTTON_ORDER.filter((name) => present.has(name))
  const extra = [...present].filter(
    (name) => !BAKERY_BUTTON_ORDER.includes(name as (typeof BAKERY_BUTTON_ORDER)[number]),
  )
  return [...ordered, ...extra]
}

export function breadCanSlice(product: { group?: string; name: string; bakery?: string }) {
  if (product.bakery === "Moss") return false
  return product.group === "Brot" && !/\bgeschnitten\b/i.test(product.name)
}

export function orderedBreadName(name: string, group: string, sliced: boolean, bakery = "") {
  if (!sliced || !breadCanSlice({ group, name, bakery })) return name
  return `${name} geschnitten`
}

export function lineMatchesRoll(lineName: string, rollName: string) {
  if (lineName === rollName) return true
  return (
    lineName.replace(/\s+geschnitten$/i, "").trim() === rollName &&
    /\bgeschnitten\b/i.test(lineName) &&
    !/\bgeschnitten\b/i.test(rollName)
  )
}

export function isFlowerLine(name: string) {
  return /(?:^|[^\p{L}])(?:rosen?|lilien?|strau(?:ß|ss)|blumen?)(?![\p{L}])/iu.test(name)
}

export function notBakedByHeidbuechel(name: string) {
  const trimmed = name.trim()
  return /^(weissbrot|weißbrot)\b/i.test(trimmed)
}

export const FRIDAY_ONLY_BREADS = [{ name: "Kümmelbrot 1Kg", sku: "M110" }] as const

export function isFridayOnlyBread(line: { name?: string; article?: string }) {
  const article = (line.article ?? "").trim().toUpperCase()
  if (FRIDAY_ONLY_BREADS.some((item) => item.sku === article)) return true
  const name = (line.name ?? "")
    .trim()
    .toLocaleLowerCase("de-DE")
    .replaceAll("ü", "u")
    .replace(/\s+/g, "")
  return name.includes("kummelbrot") && name.includes("1kg")
}

export function isFriday(isoDay: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay)
  if (!match) return false
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay() === 5
}

export function omitFromBakerOrder(line: { name?: string; article?: string }, bakery = "", deliveryDay = "") {
  const name = line.name?.trim() ?? ""
  if (!name && !line.article?.trim()) return false
  if (isEggName(name) || isFlowerLine(name)) return true
  if (deliveryDay && isFridayOnlyBread(line) && !isFriday(deliveryDay)) return true
  return bakery === "Heidbüchel" && notBakedByHeidbuechel(name)
}

export function lineBakery(line: { name?: string; article?: string; bakery?: string }): ClientBakery | "" {
  if (line.bakery === "Heidbüchel" || line.bakery === "Moss" || line.bakery === "Kockartz") return line.bakery
  const fromArticle = bakeryForArticle(line.article ?? "")
  if (fromArticle === "Heidbüchel" || fromArticle === "Moss" || fromArticle === "Kockartz") return fromArticle
  if (isEggName(line.name ?? "")) return "Heidbüchel"
  return ""
}

export function bakeriesInLines(lines: Array<{ name?: string; article?: string; quantity: number }>) {
  const found = new Set<ClientBakery>()
  for (const line of lines) {
    if (line.quantity <= 0) continue
    const bakery = lineBakery(line)
    if (bakery) found.add(bakery)
  }
  return ORDER_BAKERIES.filter((bakery) => found.has(bakery))
}

export function deliveryUnits(lines: Array<{ name?: string; article?: string; quantity: number }>) {
  const count = bakeriesInLines(lines).length
  return count > 0 ? count : 1
}

export function multipliedDelivery(
  price: number | null,
  lines: Array<{ name?: string; article?: string; quantity: number }>,
) {
  if (typeof price !== "number" || !Number.isFinite(price)) return null
  return roundMoney(price * deliveryUnits(lines))
}

export function deliveryLabel(price: number | null, units: number) {
  if (price == null) {
    if (units >= 2) return `${units} Bäckereien, ${units} Lieferungen. Der Lieferpreis steht noch nicht fest.`
    return "Der Lieferpreis steht noch nicht fest."
  }
  const one = formatEuro(price)
  if (units <= 0) return `Lieferung je Bäckerei ${one}`
  if (units === 1) return `Lieferung ${one}`
  return `Lieferung ${units} × ${one} = ${formatEuro(roundMoney(price * units))}`
}

export function linesMatch(
  left: Array<{ name: string; article?: string; quantity: number }>,
  right: Array<{ name: string; article?: string; quantity: number }>,
) {
  const key = (line: { name: string; article?: string; quantity: number }) =>
    `${line.article ?? ""}|${line.name}|${line.quantity}`
  return left.map(key).sort().join("\n") === right.map(key).sort().join("\n")
}
