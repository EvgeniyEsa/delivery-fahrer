import { roundMoney } from "./invoice-math.ts"

export const SLICE_SURCHARGE = 0.5

export function breadIsSliced(name: string) {
  return /\bgeschnitten\b/i.test(name)
}

export function slicedBreadPrice(base: number | null, name: string) {
  if (typeof base !== "number" || !Number.isFinite(base)) return null
  return breadIsSliced(name) ? roundMoney(base + SLICE_SURCHARGE) : base
}

export function breadMergeKey(bakery: string, article: string, name: string) {
  const slice = breadIsSliced(name) ? "geschnitten" : "ganz"
  const id = article.trim() || name.trim().toLocaleLowerCase("de-DE")
  return `${bakery}|${id}|${slice}`
}
